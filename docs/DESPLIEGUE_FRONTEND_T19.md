# Despliegue del Frontend en AWS con HTTPS (T19) — Santos

Cuenta y servidor **propios** (EC2). El backend (T17) ya tiene HTTPS: `https://18-232-216-137.sslip.io` (API en `/api/v1`, health en `/health`, Swagger en `/api/docs/`).
El motor de cálculo (T18, Ian) sigue pendiente.

## Arquitectura
```
Navegador ──HTTPS──▶ https://<IP-con-guiones>.sslip.io   (tu EC2: contenedor Caddy → certificado Let's Encrypt automático)
   │                      ├─ /*      ──▶ contenedor frontend (nginx + React/Vite)
   │                      └─ /calc/* ──▶ motor de Ian (T18), HTTP o HTTPS   (proxy; sin motor, el mapa usa el cálculo local de respaldo)
   └──HTTPS (directo, CORS)──▶ https://18-232-216-137.sslip.io/api/v1       (backend de Leo, T17)
```
- **Sin contenido mixto:** el sitio y la API son HTTPS. La URL de la API se incrusta al construir: `VITE_API_URL=https://18-232-216-137.sslip.io/api/v1`.
- **Dominio sin registrar nada:** `sslip.io` resuelve cualquier IP escrita con guiones (`3.80.1.2` → `3-80-1-2.sslip.io`), y Let's Encrypt emite certificado para ese nombre. El script lo calcula solo; también puedes pasar tu propio `DOMAIN`.
- **CORS:** como el navegador llama directo al backend, este debe aceptar tu origen. El `.env` de T17 usaba `CORS_ORIGIN=*`; el script lo comprueba y avisa. Si Leo lo restringió, pídele agregar tu `https://<dominio>` o usa `API_MODE=proxy` (Caddy reenvía `/api` y desaparece el tema de CORS).

## 1. Preparar AWS (una vez)
1. **EC2:** Ubuntu 24.04, `t3.small` (2 GB RAM; con menos el build de Vite es lento), 20 GB. Descarga la llave `.pem`.
2. **Security Group** (entrada): TCP **22** (solo tu IP), TCP **80** y **443** (`0.0.0.0/0`). El 80 es necesario para que Let's Encrypt valide el dominio.
3. **Elastic IP** asignada a la instancia (EC2 → Elastic IPs → Allocate → Associate). Sin ella la IP, y por tanto el dominio `sslip.io`, cambian al reiniciar.

## 2. Desplegar
```bash
ssh -i <llave>.pem ubuntu@<ELASTIC_IP>
git clone https://github.com/Leonardo251207/plataforma-monitoreo-aire.git
cd plataforma-monitoreo-aire
bash deploy/aws-ec2-deploy-t19.sh
```
El script instala Docker si falta, deriva el dominio (`<ip>.sslip.io`), verifica el DNS, construye el frontend, levanta Caddy, espera el certificado y comprueba:
login de prueba contra el backend HTTPS, CORS para tu dominio y el proxy del motor. Al final imprime tu URL `https://...sslip.io`.

Variantes:
```bash
DOMAIN=aire-santos.duckdns.org bash deploy/aws-ec2-deploy-t19.sh                 # dominio propio (debe apuntar a la IP)
API_MODE=proxy bash deploy/aws-ec2-deploy-t19.sh                                  # si el CORS del backend bloquea
CALC_UPSTREAM=https://<IP_MOTOR>.sslip.io bash deploy/aws-ec2-deploy-t19.sh      # cuando Ian publique el motor (T18)
```
Mientras no exista el motor, `/calc` responde 502 y el mapa interpolado usa el **cálculo local de respaldo** (con etiqueta visible).

## Verificación
```bash
curl -I https://<tu-dominio>/                              # 200, certificado válido
curl -s https://18-232-216-137.sslip.io/health             # {"status":"ok",...}
sudo docker ps                                             # aire_caddy y aire_frontend "Up"
sudo docker logs --tail 50 aire_caddy
```
En el navegador: abrir DevTools → Network → iniciar sesión; la petición a `.../api/v1/auth/login` debe ir a `18-232-216-137.sslip.io` con estado 200.
Recargar una ruta como `/estaciones` debe funcionar (nginx usa `try_files`).

## Problemas frecuentes
| Síntoma | Causa probable | Solución |
|---|---|---|
| El script dice que el dominio no apunta a la instancia | DNS (propio) sin actualizar | Con `sslip.io` no ocurre; con DuckDNS espera 1–2 min |
| Sin certificado; errores ACME en el log de Caddy | Puertos 80/443 cerrados | Revisar el Security Group |
| Consola: "blocked by CORS policy" | Backend con `CORS_ORIGIN` restringido | Pedir a Leo añadir tu origen, o `API_MODE=proxy` |
| Login falla / "No se pudo conectar" | Backend caído o `VITE_API_URL` incorrecta | `curl https://18-232-216-137.sslip.io/health`; revisar `deploy/frontend-https/.env` y volver a ejecutar el script |
| Mapa con etiqueta "Cálculo local de respaldo" | Motor (T18) sin desplegar o inalcanzable | Ejecutar con `CALC_UPSTREAM` cuando Ian publique |
| Kriging da error | Exige ≥ 3 estaciones con dato en esa fecha | Otra fecha, o IDW |
| Importar CSV grande falla | Límite de 10 MB del backend | Dividir el archivo |
| Límite de emisión de Let's Encrypt | Muchas emisiones del mismo nombre | Caddy reintenta con ZeroSSL; espera o usa otro `DOMAIN` |

## Dependencias externas (riesgo para la demo)
El sitio depende de que la instancia de Leonardo (backend + BD + su HTTPS) y la de Ian (motor) sigan **encendidas** hasta la entrega.
Cambiar la URL del backend exige reconstruir (la URL va incrustada): vuelve a ejecutar el script con `API_BASE=...`.

## Checklist de prueba en vivo (T16/T19)
| Rol | Correo | Debe ver | No debe ver |
|---|---|---|---|
| Administrador | admin@aire.local | Todo: Mapa, Usuarios, Estaciones, Captura, Mapas, Terreno 3D, Zonas, Comparación | — |
| Técnico | tecnico@aire.local | Mapa, Captura | Usuarios, Estaciones, Mapas, Zonas… |
| Analista | analista@aire.local | Mapa, Mapas, Terreno 3D, Zonas, Comparación | Usuarios, Estaciones, Captura |
| Consulta | consulta@aire.local | Mapa, Mapas, Terreno 3D, Zonas | Comparación, Captura, Usuarios… |

Contraseña de todos: `Aire2026!`. Además: importar `database/samples/*.csv`, mapa IDW y Kriging, reporte PDF desde Zonas críticas, exportar mapa PNG/PDF, cerrar sesión.

## Guion del video T19 (rostro minimizado)
1. **Intro (20 s):** nombre, rol y qué se despliega.
2. **AWS (1–2 min):** consola → instancia EC2, Security Group (22/80/443), Elastic IP.
3. **Despliegue (1–2 min):** ejecutar `deploy/aws-ec2-deploy-t19.sh` (se puede acelerar el build al editar) y mostrar el mensaje final con la URL; `docker ps`.
4. **HTTPS (20 s):** abrir la URL y mostrar el candado/certificado; en DevTools, la API en `18-232-216-137.sslip.io`.
5. **Prueba en vivo (2–3 min):** login con los 4 roles → recorrido breve (mapa, captura/importación, mapa IDW/Kriging, zonas críticas, comparación, 3D).
6. **Cierre (15 s):** URL final y siguiente paso (video técnico).
