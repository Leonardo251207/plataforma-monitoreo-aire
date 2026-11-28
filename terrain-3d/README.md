# `terrain-3d` — Visor 3D de terreno (T05)

Módulo reutilizable de **React + Three.js** para visualizar un Modelo Digital de Elevación (DEM) como una malla 3D interactiva.

Cubre **RF-02.2–02.5**:

- Procesar información de elevación del terreno.
- Generar el modelo tridimensional a partir de los datos topográficos.
- Visualizar el terreno en 3D.
- Acercar, alejar, rotar y desplazar el modelo.

La app de demo standalone no forma parte de este paquete; este módulo es lo que se integra en el frontend principal (T16).

## Requisitos

- React 19+
- Three.js 0.174+
- Un bundler que entienda TypeScript y CSS (Vite recomendado)

## Instalación

Dentro del frontend:

```bash
npm install three
```

Luego importa el módulo por ruta relativa o alias:

```tsx
import { Terrain3D } from "../features/terrain-3d";
```

Si se usa como paquete local, agrega la carpeta al workspace o un alias de Vite/TypeScript.

## Uso mínimo

El contenedor **debe tener altura**; el componente ocupa el 100% de su padre.

```tsx
import { useEffect, useState } from "react";
import {
  Terrain3D,
  cargarDemDesdeArchivo,
  type Malla3DResponse,
} from "../features/terrain-3d";

export function TerrainPanel() {
  const [malla, setMalla] = useState<Malla3DResponse | null>(null);
  const [exageracion, setExageracion] = useState(3);
  const [wireframe, setWireframe] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  async function onFile(file: File) {
    const { malla } = await cargarDemDesdeArchivo(file, file.name, 200);
    setMalla(malla);
  }

  return (
    <div style={{ height: "70vh", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", gap: 8, padding: 8 }}>
        <input
          type="file"
          accept=".asc,.csv,.txt,.json,.xyz,.tif,.tiff"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
          }}
        />
        <label>
          Exageración
          <input
            type="range"
            min={1}
            max={5}
            step={0.1}
            value={exageracion}
            onChange={(e) => setExageracion(Number(e.target.value))}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={wireframe}
            onChange={(e) => setWireframe(e.target.checked)}
          />
          Wireframe
        </label>
        <button type="button" onClick={() => setResetSignal((n) => n + 1)}>
          Reset cámara
        </button>
      </div>

      <div style={{ flex: 1, minHeight: 0 }}>
        <Terrain3D
          malla={malla}
          exageracion={exageracion}
          wireframe={wireframe}
          resetSignal={resetSignal}
        />
      </div>
    </div>
  );
}
```

## Props de `Terrain3D`

| Prop | Tipo | Descripción |
|---|---|---|
| `malla` | `Malla3DResponse \| null` | Vértices, índices, bbox y estadísticas del DEM. |
| `exageracion` | `number` | Escala vertical; recomendado `3` para terrenos de bajo relieve. |
| `wireframe` | `boolean` | Muestra la malla de triángulos. |
| `resetSignal` | `number` | Incrementa el valor para resetear la cámara. |
| `isLoading` | `boolean` | Muestra el overlay de carga. |
| `className` | `string` | Clase adicional para el contenedor. |

## API de `calc-engine`

El cliente usa:

- `POST /api/v1/dem/importar` (multipart)
- `GET /api/v1/dem/{id}/malla-3d`

Configura la URL con:

```env
VITE_CALC_URL=http://localhost:8000/api/v1
```

Si no se define, usa `http://localhost:8000/api/v1`.

## Exports

- `Terrain3D` y `Terrain3DProps`
- `buildTerrainGeometryData`, `computeBounds`, `computeTerrainStats`, `projectLonLatToMeters`, `METERS_PER_DEG_LAT`
- `ELEVATION_COLOR_STOPS`, `normalizeElevation`, `interpolateColorRamp`, `elevationToRgb`, `buildElevationColors`, `hexToRgb01`
- `importarDem`, `obtenerMalla3D`, `cargarDemDesdeArchivo`, `CALC_URL`, `CALC_ORIGIN`
- Tipos: `BBox`, `Malla3DResponse`, `DemImportResponse`, `TerrainBounds`, `TerrainGeometryData`, `TerrainStats`, `ColorStop`

## Scripts

```bash
npm run test       # Vitest (helpers de geometría y color)
npm run build      # TypeScript --noEmit
```

## Notas

- El DEM se pide a `calc-engine`; el componente no procesa archivos por sí mismo.
- El límite de `maxCeldas` es 400 en T02; el cliente usa 200 por rendimiento.
- Las mejoras visuales (hillshade, paleta más natural, texturas) quedan para T13.
- Para superponer estaciones o mapas de contaminación (RF-02.6 / RF-06.8), T13 puede extender este componente con capas adicionales sobre la misma escena.
