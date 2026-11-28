# Motor de Cálculo 3D e Interpolación (Ian)

Responsable: **Ian** (`T02`, `T05`, `T09`, `T13`, `T18`).

## Módulos a implementar aquí
- **T02:** Parser de archivos DEM (`geotiff`, `asc`, `csv`, `json`), validación geográfica (`lat/lon/m.s.n.m.`) y delimitación por polígonos (`RF-01`, `RF-02.1`).
- **T05:** Procesamiento de malla topográfica 3D (`RF-02.2–02.5`).
- **T09:** Interpolación espacial **IDW** y **Kriging** cumpliendo con `contracts/calc_schemas.py` y `contracts/openapi.json` (`POST /calc/interpolar`).
- **T13:** Superposición 3D de estaciones y concentraciones + sustento matemático.
