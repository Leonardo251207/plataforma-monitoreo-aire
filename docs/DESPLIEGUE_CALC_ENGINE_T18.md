# Despliegue del motor de cálculo 3D / IDW / Kriging en AWS — T18 (Ian)

Servicio FastAPI de T02/T05/T09/T13 desplegado en una **EC2 propia** con Docker y
HTTPS automático (Let's Encrypt + `sslip.io`). El frontend (T19) lo consume a
través de su proxy `/calc`.

## Arquitectura

```
Navegador ──HTTPS──▶ https://<frontend>.sslip.io
   │                      └─ /calc/* ──▶ Caddy del frontend ──▶ motor (T18)
   │                                                          │
   └── directo (opcional, CORS) ─────────────────────────────▶ https://calc.<ip>.sslip.io
                                                                 ├─ /health
                                                                 ├─ /docs (Swagger)
                                                                 └─ /api/v1/{calc,dem,geo}/*
```

- **EC2**: Ubuntu 24.04, `t3.micro` (con swap de 1 GB) o `t3.small`.
- **Contenedores**: `calc-engine` (Python 3.12 + uvicorn) y `caddy` (TLS).
- **Persistencia**: volumen Docker `calc_data` montado en `/app/data` (DEMs).
- **Puertos**: 22 (SSH, solo tu IP), 80 y 443 (públicos). El 8000 no se expone.

## Archivos

| Archivo | Uso |
|---|---|
| `deploy/calc-engine-https/docker-compose.yml` | Motor + Caddy aislados |
| `deploy/calc-engine-https/Caddyfile` | HTTPS y proxy al motor |
| `deploy/aws-ec2-deploy-t18.sh` | Despliegue idempotente + smoke tests |
| `calc-engine/Dockerfile` | Imagen del motor (T16) |

## 1. Preparar AWS (una vez)

1. **EC2 → Launch instance**: Ubuntu 24.04 LTS, `t3.micro` o `t3.small`, 8–16 GB.
2. **Key pair**: descargar el `.pem` (por ejemplo `calc-engine-key.pem`).
3. **Security Group**:
   - TCP 22 desde tu IP.
   - TCP 80 y 443 desde `0.0.0.0/0` (Let's Encrypt necesita el 80).
4. **Elastic IP**: asignar y asociar a la instancia. Sin esto el dominio
   `sslip.io` cambia al reiniciar.
5. `sslip.io` no requiere configuración DNS: `calc.23-21-195-46.sslip.io`
   resuelve a `23.21.195.46` (IP con guiones).

## 2. Desplegar

```bash
ssh -i calc-engine-key.pem ubuntu@<ELASTIC_IP>
git clone https://github.com/Leonardo251207/plataforma-monitoreo-aire.git
cd plataforma-monitoreo-aire

# En la rama de T18 mientras no esté mergeada:
BRANCH=HVT-IAN/t18-despliegue-calc bash deploy/aws-ec2-deploy-t18.sh

# Después del merge a main:
bash deploy/aws-ec2-deploy-t18.sh
```

El script:

1. Crea swap de 1 GB si la instancia tiene menos de 2.5 GB de RAM.
2. Instala Docker y Compose si faltan.
3. Clona/actualiza la rama indicada.
4. Deriva `DOMAIN=calc.<ip>.sslip.io` y verifica que resuelva a la instancia.
5. Escribe `deploy/calc-engine-https/.env`.
6. Construye y levanta `calc-engine` + `caddy`.
7. Espera el certificado y ejecuta los smoke tests (health, Swagger, IDW,
   Kriging, importación de DEM y malla 3D, CORS).

## 3. Variables

`deploy/calc-engine-https/.env`:

```env
DOMAIN=calc.23-21-195-46.sslip.io
PUBLIC_IP=23.21.195.46
CORS_ORIGIN=*
```

- `CORS_ORIGIN=*` es válido para la demo (sin cookies). Si el frontend llama
  **directo** al motor, usar el dominio real:
  `CORS_ORIGIN=https://<frontend>.sslip.io,http://localhost:5173`.
- Con el proxy `/calc` de T19 el navegador no llama directo: CORS no aplica.

## 4. Verificación manual

```bash
curl -s https://calc.23-21-195-46.sslip.io/health
# {"status":"ok","service":"calc-engine"}

curl -s -o /dev/null -w '%{http_code}\n' https://calc.23-21-195-46.sslip.io/docs
# 200

# IDW con el fixture de 6 estaciones
curl -s -X POST https://calc.23-21-195-46.sslip.io/api/v1/calc/interpolar \
  -H 'Content-Type: application/json' \
  --data-binary @calc-engine/tests/fixtures/estaciones_pm25.json

# DEM + malla 3D
curl -s -X POST https://calc.23-21-195-46.sslip.io/api/v1/dem/importar \
  -F 'archivo=@calc-engine/tests/fixtures/dem_valido.asc;type=text/plain' \
  -F 'nombre=demo' -F 'maxCeldas=200'
```

## 5. Integración con el frontend (T19)

En la EC2 del frontend, `deploy/frontend-https/.env`:

```env
CALC_UPSTREAM=https://calc.23-21-195-46.sslip.io
```

y volver a levantar Caddy:

```bash
sudo docker compose -f deploy/frontend-https/docker-compose.yml \
  --env-file deploy/frontend-https/.env up -d caddy
```

### Ajuste necesario en el Caddyfile de T19

El rewrite actual (`rewrite * /api/v1{uri}`) solo funciona para
`/calc/interpolar`; para DEM y geo antepone `/calc` y rompe la ruta. Reemplazar
el bloque `handle /calc/*` por:

```caddyfile
handle /calc/interpolar {
	rewrite * /api/v1/calc/interpolar
	reverse_proxy {$CALC_UPSTREAM} {
		header_up Host {upstream_hostport}
	}
}

handle_path /calc/dem/* {
	rewrite * /api/v1/dem{uri}
	reverse_proxy {$CALC_UPSTREAM} {
		header_up Host {upstream_hostport}
	}
}

handle_path /calc/geo/* {
	rewrite * /api/v1/geo{uri}
	reverse_proxy {$CALC_UPSTREAM} {
		header_up Host {upstream_hostport}
	}
}
```

Con eso quedan funcionando:

| Llamada del frontend | Llega al motor |
|---|---|
| `/calc/interpolar` | `/api/v1/calc/interpolar` |
| `/calc/dem/importar` | `/api/v1/dem/importar` |
| `/calc/geo/...` | `/api/v1/geo/...` |

> Alternativa sin tocar Caddy: compilar el frontend con
> `VITE_CALC_URL=https://calc.<ip>.sslip.io/api/v1` y cambiar
> `frontend/src/api/interpolation.ts` para que agregue `/calc/interpolar`.
> No se recomienda porque obliga a reconstruir el frontend.

## 6. Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| `health` no responde | Caddy aún emitiendo certificado | Esperar 2 min; `sudo docker logs --tail 80 aire_calc_caddy` |
| Error ACME / sin certificado | Puertos 80/443 cerrados o DNS no apunta a la IP | Revisar Security Group y Elastic IP |
| `502` desde el frontend | `CALC_UPSTREAM` incorrecto o motor caído | `curl` al `/health` del motor; revisar `.env` |
| OOM / contenedor reiniciándose | `t3.micro` sin swap | Verificar `free -m`; el script crea 1 GB de swap |
| DEM no persiste tras recrear | Volumen no montado | `docker volume ls` debe mostrar `calc-engine-https_calc_data` |
| Kriging 422 | Menos de 3 estaciones con dato | Usar IDW o más estaciones |

## 7. Checklist para pruebas (compañero)

- [ ] `GET /health` → `{"status":"ok","service":"calc-engine"}`.
- [ ] `GET /docs` → 200 y Swagger visible.
- [ ] `POST /api/v1/geo/validar-coordenadas` con lat/lon de CDMX → `valido: true`.
- [ ] `POST /api/v1/dem/importar` con `dem_valido.asc` → `id` y `GET .../malla-3d` → `vertices`.
- [ ] `POST /api/v1/calc/interpolar` IDW → `estadisticas`, `celdas` (40×40) y `esEstimacion: true`.
- [ ] El mismo payload con `KRIGING` → `modeloVariograma` no nulo.
- [ ] Reiniciar el contenedor y repetir `GET .../malla-3d` con el mismo `id` (persistencia).
- [ ] Frontend T19: `/calc/interpolar` responde 200 (sin etiqueta de respaldo).
- [ ] Frontend T19: importar un DEM desde el visor 3D funciona.
- [ ] CORS: `OPTIONS` con `Origin` del frontend devuelve `Access-Control-Allow-Origin`.

## 8. Guion del video T18 (5–8 min, rostro minimizado)

1. **Intro (20 s):** nombre, T18 y qué se despliega.
2. **AWS (1–2 min):** EC2, Security Group (22/80/443), Elastic IP.
3. **Despliegue (1–2 min):** SSH, `bash deploy/aws-ec2-deploy-t18.sh`, salida final.
4. **Servicio (1 min):** `docker ps`, logs de Caddy, certificado HTTPS.
5. **Prueba en vivo (2–3 min):** Swagger, IDW y Kriging, DEM + malla 3D, visor 3D del frontend apuntando al motor.
6. **Cierre (15 s):** URL pública y siguiente paso.

## 9. Operación

- Mantener la instancia y la Elastic IP hasta la entrega (T24).
- No borrar los volúmenes `caddy_data` ni `calc_data`.
- Actualizar: `git pull` + `sudo docker compose ... up -d --build`.
- Costo aproximado: `t3.micro` dentro de free tier (750 h/mes); tráfico mínimo.

## 10. Estado del despliegue (verificado)

Instancia de Ian, desplegada desde `HVT-IAN/t18-despliegue-calc`:

| Elemento | Valor |
|---|---|
| URL pública | `https://calc.23-21-195-46.sslip.io` |
| Health | `200` → `{"status":"ok","service":"calc-engine"}` |
| Swagger | `200` en `/docs` y `/openapi.json` |
| IDW | `200`, 1 600 celdas (40 × 40), `esEstimacion: true` |
| Kriging | `200`, 1 600 celdas, `modeloVariograma` esférico |
| DEM + malla 3D | `201` al importar, `200` en `/malla-3d` |
| Persistencia | La malla sigue disponible tras `docker restart aire_calc_engine` |
| CORS | Preflight devuelve `access-control-allow-origin: *` |

Notas de la puesta en marcha:

- Los wheels de `rasterio` necesitan `libexpat1`; sin él el contenedor reinicia.
- El disco raíz por defecto (8 GB) se llena con la caché de build; el script
  limpia la caché si hay menos de 1.5 GB libres y usa swap de 1 GB.
- Caddy espera a que el motor esté `healthy` antes de arrancar.
- `CALC_UPSTREAM` para T19: `https://calc.23-21-195-46.sslip.io`.
