# Plataforma Web de Monitoreo de Contaminación del Aire

Proyecto de Cálculo — Sistema geoespacial y matemático para el análisis de concentración de contaminantes atmosféricos ($\text{PM}_{2.5}, \text{PM}_{10}, \text{NO}_2, \text{SO}_2, \text{CO}, \text{O}_3$), variables meteorológicas, modelado 3D del terreno (DEM) e interpolación espacial (**IDW** y **Kriging**).

## Arquitectura del Monorepo

```text
plataforma-monitoreo-aire/
├── database/              # [Leonardo - T01] SQL PostgreSQL + PostGIS y seeds iniciales
├── contracts/             # [Leonardo - T01] Contrato OpenAPI (Swagger JSON), tipos TS y esquemas Python
├── backend/               # [Leonardo - T04, T06, T10, T12, T16] API REST Node.js/TypeScript + Prisma
├── calc-engine/           # [Ian - T02, T05, T09, T13] Microservicio Python (DEM, 3D, IDW, Kriging)
├── frontend/              # [Santos - T03, T07, T08, T11, T14, T15] App Web React + Vite + Leaflet + Three.js
├── docker-compose.yml     # Base de datos local PostgreSQL + PostGIS lista en 1 comando
└── .env.example           # Variables de entorno compartidas
```

## Arranque rápido de Base de Datos (Local)

```bash
cp .env.example .env
docker compose up -d
```

Esto levanta PostgreSQL 16 + PostGIS en el puerto `5432` y ejecuta automáticamente `database/001_schema.sql` y `database/002_seed_defaults.sql`.

## Qué desbloquea `T01` de inmediato

- **Ian (`T02`):** Usar `contracts/openapi.json` (sección `/api/v1/geo/*` y `/api/v1/dem/*`), `contracts/calc_schemas.py` y trabajar dentro de `calc-engine/`.
- **Santos (`T03`):** Usar `contracts/openapi.json` y `contracts/types.ts` para crear la UI base, rutas por rol (`Administrador`, `Tecnico`, `Analista`, `Consulta`) y mapa 2D en `frontend/`.
- **Leonardo (`T04`):** Implementar Auth, usuarios y permisos de los 4 roles (`RF-10`) en `backend/` usando `backend/prisma/schema.prisma`.
