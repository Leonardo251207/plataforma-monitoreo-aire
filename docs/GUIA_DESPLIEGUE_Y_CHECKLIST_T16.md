# Guía de Integración E2E (T16) y Despliegue en Nube (T17, T18, T19)

Responsable T16: **Leonardo** — Integración total (`backend/`, `calc-engine/`, `terrain-3d/`, `frontend/`), matriz de pruebas de los 4 roles y preparación de contenedores/variables para AWS.

---

## 1. Checklist de Integración E2E (RF-01 a RF-10)

| Módulo / RF | Servicio(s) | Verificación | Estado |
| :--- | :--- | :--- | :--- |
| **RF-01** Geografía y polígonos | `calc-engine` + `database` | Validación lat/lon/m.s.n.m. + polígonos PostGIS | ✅ Integrado |
| **RF-02** Modelos DEM y Terreno 3D | `calc-engine` + `terrain-3d` + `frontend` (`/terreno-3d`) | Importación DEM + visor 3D interactivo con zoom/rotar/pan + estaciones | ✅ Integrado |
| **RF-03** Estaciones de monitoreo | `backend` + `frontend` (`/estaciones`, `/mapa`) | CRUD Admin, activar/desactivar, historial por estación y mapa 2D | ✅ Integrado |
| **RF-04** Contaminantes y rangos | `backend` + `frontend` (`/captura`) | Manual + importación CSV/Excel + validación rangos configurables | ✅ Integrado |
| **RF-05** Meteorología y correlación | `backend` + `frontend` (`/captura`, `/analisis/meteorologia-contaminacion`) | Temp, viento, dirección cardinal automática y Pearson/regresión | ✅ Integrado |
| **RF-06** Mapas 2D/3D e interpolación | `calc-engine` + `frontend` (`/mapas-contaminacion`, `/terreno-3d`) + `backend` | IDW y Kriging distinguiendo estimado vs. real, superposición 3D y **Exportar PNG/PDF** | ✅ Integrado |
| **RF-07** Zonas críticas y heatmaps | `frontend` (`/zonas-criticas`) + `backend` (`/umbrales`, `/reportes`) | Umbrales configurables, mapa de calor, stats mín/máx/prom, ranking y reporte | ✅ Integrado |
| **RF-08** Comparación temporal | `frontend` (`/comparacion`) + `backend` (`/mediciones`) | Evolución día/semana/mes/año y comparativa multi-fecha | ✅ Integrado |
| **RF-09** Reportes | `backend` (`/reportes/generar`, `/reportes/historial`) | Descarga real PDF, CSV y JSON por contaminante, estación y zonas críticas | ✅ Integrado |
| **RF-10** Seguridad y 4 roles | `backend` + `frontend` (`/login`, `/usuarios`) | JWT con logout revocable + RBAC para `Administrador`, `Tecnico`, `Analista`, `Consulta` | ✅ Integrado |

---

## 2. Matriz de Permisos de los 4 Roles (Pruebas T16)

Cuentas demo cargadas por `npm run seed` (contraseña: `Aire2026!`):

| Rol | Correo demo | Acceso UI | Permisos Backend verificados |
| :--- | :--- | :--- | :--- |
| **Administrador** | `admin@aire.local` | Todas las vistas (`/mapa`, `/usuarios`, `/estaciones`, `/captura`, `/mapas-contaminacion`, `/terreno-3d`, `/zonas-criticas`, `/comparacion`) | Total: CRUD usuarios, roles, estaciones, umbrales, mediciones, reportes |
| **Técnico** | `tecnico@aire.local` | `/mapa`, `/captura` | Escritura en `/mediciones`, `/meteorologia`, `/importar`; `403` en `/usuarios` y `POST /estaciones` |
| **Analista** | `analista@aire.local` | `/mapa`, `/mapas-contaminacion`, `/terreno-3d`, `/zonas-criticas`, `/comparacion` | Lectura total + correlación meteo-aire + `POST /reportes/generar`; `403` al escribir mediciones |
| **Consulta** | `consulta@aire.local` | `/mapa`, `/mapas-contaminacion`, `/terreno-3d`, `/zonas-criticas` | Solo lectura + exportar mapa PNG/PDF; `403` en `/usuarios`, `/reportes/generar` y escritura |

---

## 3. Variables de Entorno y Despliegue en Nube (Videos individuales con rostro)

### T17 — Leonardo (Base de Datos + Backend API en AWS)
- **BD:** AWS RDS PostgreSQL 16 (activar extensión `postgis` y ejecutar `database/001_schema.sql` + `database/002_seed_defaults.sql`).
- **Backend:** AWS EC2 (Docker con `backend/Dockerfile`) o AWS App Runner.
- **Variables obligatorias:**
  ```env
  PORT=4000
  DATABASE_URL=postgresql://<USER>:<PASS>@<RDS_ENDPOINT>:5432/monitoreo_aire?schema=public
  JWT_SECRET=<clave_segura_64_caracteres>
  JWT_EXPIRES_IN=8h
  CORS_ORIGIN=https://<DOMINIO_FRONTEND>,http://localhost:5173
  CALC_ENGINE_URL=https://<DOMINIO_CALC_ENGINE>
  ```
- **Inicializar datos demo en RDS:** `npm run seed` (dentro de `backend/`).
- **Verificación en vivo:** `GET https://<DOMINIO_BACKEND>/health` y `/api/docs`.

### T18 — Ian (Motor de Cálculo 3D / IDW / Kriging en AWS)
- **Servicio:** AWS EC2 (Docker con `calc-engine/Dockerfile`) o AWS App Runner (puerto `8000`).
- **Variables obligatorias:**
  ```env
  CORS_ORIGIN=https://<DOMINIO_FRONTEND>,http://localhost:5173
  ```
- **Verificación en vivo:** `GET https://<DOMINIO_CALC_ENGINE>/health` y `POST /api/v1/calc/interpolar`.

### T19 — Santos (Frontend Web en AWS Amplify / S3+CloudFront / Vercel)
- **Build:** Carpeta raíz del repo o `frontend/Dockerfile` (requiere acceso a `../terrain-3d/`).
- **Variables de build obligatorias:**
  ```env
  VITE_API_URL=https://<DOMINIO_BACKEND>/api/v1
  VITE_CALC_URL=https://<DOMINIO_CALC_ENGINE>/api/v1/calc
  VITE_USE_MOCK=false
  ```
- **Prueba E2E final:** Iniciar sesión con cada uno de los 4 roles, cargar mapa 2D/3D, probar IDW/Kriging y descargar un reporte PDF/PNG.
