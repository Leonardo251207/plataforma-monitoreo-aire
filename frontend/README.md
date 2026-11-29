# Frontend Web — Plataforma de Monitoreo del Aire (Santos)

Responsable: **Santos** (`T03`, `T07`, `T08`, `T11`, `T14`, `T15`, `T19`).

## Módulos a implementar aquí
- **T03:** Inicialización React + Vite + TypeScript, enrutamiento por los 4 roles (`Administrador`, `Tecnico`, `Analista`, `Consulta`) y mapa 2D base estilo `waqi.info`.
- **T07:** Pantallas de Login, gestión de usuarios/estaciones y visualización de estaciones en mapa (`RF-03.7`, `RF-10`).
- **T08:** Formularios manuales e importador CSV/Excel de mediciones y meteorología (`RF-04.7–04.9`, `RF-05`).
- **T11:** Mapas de contaminación 2D conectados a `IDW` / `Kriging` (`contracts/types.ts`).
- **T14 & T15:** Zonas críticas, mapas de calor, estadísticas y comparación temporal (`RF-07`, `RF-08`).

## Estado
- **T03 listo:** React + Vite + TS, login con JWT, rutas protegidas por rol, mapa 2D (Leaflet) con burbujas de color estilo waqi.info.
- Pantallas de T07/T08/T11/T14/T15 son `Placeholder` por ahora.

## Correr en local
```bash
cd frontend
cp .env.example .env     # VITE_USE_MOCK=true si el backend no está levantado
npm install
npm run dev              # http://localhost:5173
```
Usuarios semilla (contraseña `Aire2026!`): admin@aire.local, tecnico@aire.local, analista@aire.local, consulta@aire.local
