# `terrain-3d` — Visor 3D de terreno y superposición de contaminación (T05 + T13)

Módulo reutilizable de **React + Three.js** para visualizar un Modelo Digital de Elevación (DEM) en 3D y superponer superficies interpoladas de concentración de contaminantes (IDW / Kriging) junto con marcadores 3D de estaciones de monitoreo.

Cubre **RF-02.2–02.6** y **RF-06.8**:

- Procesar información topográfica (DEM) hasta 400 celdas y generar la malla 3D interactiva.
- Drapear la superficie de concentración interpolada por `calc-engine` (T09) sobre el relieve.
- Renderizar pines 3D y etiquetas `CSS2D` de estaciones apoyados sobre la superficie del terreno.
- Mostrar tooltip interactivo con valor estimado, coordenadas y varianza de error (Kriging).
- Alternar la leyenda entre elevación y concentración.
- Aplicar pulido visual: hillshade topográfico, paleta natural de 5 paradas y textura procedural de grano.

> **Nota:** La aplicación de demo standalone vive **fuera del repositorio** (en `C:\Users\ian22\orca\demos\t13-superposicion-3d`) y consume este módulo vía alias `@terrain3d`.

---

## Requisitos

- React 19+
- Three.js 0.174+ (incluye `OrbitControls` y `CSS2DRenderer`)
- Un bundler con soporte de TypeScript y CSS (Vite recomendado)

---

## Ejemplo de uso con `interpolar()` y capa de contaminación

El contenedor padre **debe tener altura definida**; el componente ocupa el 100% de su contenedor.

```tsx
import { useState } from "react";
import {
  Terrain3D,
  cargarDemDesdeArchivo,
  interpolar,
  MAX_CELDAS_DEM,
  type InterpolacionResponse,
  type Malla3DResponse,
  type PuntoEstacion,
} from "../features/terrain-3d";

export function TerrainPollutionPanel({ estaciones }: { estaciones: PuntoEstacion[] }) {
  const [malla, setMalla] = useState<Malla3DResponse | null>(null);
  const [interpolacion, setInterpolacion] = useState<InterpolacionResponse | null>(null);
  const [exageracion, setExageracion] = useState(3);
  const [opacidad, setOpacidad] = useState(0.72);
  const [resetSignal, setResetSignal] = useState(0);

  async function cargarTodo(file: File) {
    const { malla: nuevaMalla } = await cargarDemDesdeArchivo(
      file,
      file.name,
      MAX_CELDAS_DEM,
    );
    setMalla(nuevaMalla);

    const resultado = await interpolar({
      contaminante: "PM2.5",
      metodo: "KRIGING",
      fechaHora: "2026-11-22T18:00:00Z",
      resolucionGrid: 120,
      variograma: "spherical",
      estaciones,
      bbox: nuevaMalla.bbox,
    });
    setInterpolacion(resultado);
  }

  return (
    <div style={{ height: "75vh" }}>
      <Terrain3D
        malla={malla}
        exageracion={exageracion}
        wireframe={false}
        resetSignal={resetSignal}
        interpolacion={interpolacion}
        estaciones={estaciones}
        mostrarContaminacion
        mostrarEstaciones
        opacidadContaminacion={opacidad}
        mostrarHillshade
        mostrarTextura
        onEstacionClick={(est) => console.log("Estación:", est.codigo)}
      />
    </div>
  );
}
```

---

## Props de `Terrain3D`

Todas las props introducidas en T13 son **opcionales**, manteniendo compatibilidad total con T05 y T16.

| Prop | Tipo | Default | Descripción |
|---|---|---|---|
| `malla` | `Malla3DResponse \| null` | requerido | Vértices, índices, bbox y estadísticas del DEM. |
| `exageracion` | `number` | requerido | Escala vertical del terreno, la capa drapeada y la altura base de pines. |
| `wireframe` | `boolean` | requerido | Muestra la malla de triángulos del terreno. |
| `resetSignal` | `number` | requerido | Incrementa el valor para reencuadrar la cámara. |
| `isLoading` | `boolean` | `false` | Muestra el overlay de carga. |
| `className` | `string` | `undefined` | Clase CSS adicional para el contenedor. |
| `interpolacion` | `InterpolacionResponse \| null` | `null` | Resultado de `POST /api/v1/calc/interpolar` (T09). |
| `estaciones` | `PuntoEstacion[] \| null` | `null` | Estaciones reales a renderizar como pines 3D con etiqueta. |
| `mostrarContaminacion` | `boolean` | `true` | Muestra/oculta la superficie drapeada y la leyenda de concentración. |
| `mostrarEstaciones` | `boolean` | `true` | Muestra/oculta los pines 3D y las etiquetas `CSS2D`. |
| `opacidadContaminacion` | `number` | `0.72` | Opacidad de la capa de concentración (`0`–`1`). |
| `mostrarHillshade` | `boolean` | `true` | Aplica sombreado topográfico a la elevación y a la capa drapeada. |
| `mostrarTextura` | `boolean` | `true` | Activa/desactiva la textura procedural de grano sobre el terreno. |
| `onEstacionClick` | `(estacion: PuntoEstacion) => void` | `undefined` | Callback al hacer clic en un pin de estación. |
| `onCeldaHover` | `(info: CeldaHoverInfo \| null) => void` | `undefined` | Callback al pasar el cursor sobre el terreno con capa activa. |

---

## Pulido visual y paletas

- **Paleta natural de terreno (`ELEVATION_COLOR_STOPS`):** `#1B5E20` (valle, `0.00`), `#6D8B3D` (olivo, `0.30`), `#B8A265` (arena, `0.55`), `#8D6E63` (marrón, `0.78`), `#E8E4DC` (nieve, `1.00`).
- **Paleta de contaminación tipo AQI (`CONTAMINATION_COLOR_STOPS`):** `#00E400` (`0.00`), `#FFFF00` (`0.25`), `#FF7E00` (`0.50`), `#FF0000` (`0.75`), `#8F3F97` (`1.00`).
- **Hillshade (`buildHillshade`):** diferencias finitas sobre la malla DEM con luz por defecto desde el noroeste (`azimuth = 315°`, `altitude = 45°`), acotado a `[0.55, 1.15]` (terreno plano ≈ `1.0`).
- **Textura procedural (`createNoiseTexture`):** ruido determinista suavizado y envoltura periódica (`RepeatWrapping`, `8×8`) multiplicado con los colores de vértice.

---

## Sustento matemático

Consulta la documentación detallada de IDW, variograma empírico, modelos teóricos y Kriging Ordinario en:

- [docs/sustento-matematico.md](./docs/sustento-matematico.md)

---

## API de `calc-engine`

- `POST /api/v1/dem/importar` (multipart; `maxCeldas` default `200`, constante `MAX_CELDAS_DEM = 400`)
- `GET /api/v1/dem/{id}/malla-3d`
- `POST /api/v1/calc/interpolar` (`interpolar()`)

Configura la URL base con `VITE_CALC_URL` (por defecto `http://localhost:8000/api/v1`).

---

## Pruebas y verificación de tipos

```bash
npm run test       # Vitest (geometría, colores, overlay, hillshade y textura)
npm run build      # TypeScript --noEmit
```
