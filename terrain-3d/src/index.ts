export { Terrain3D } from "./components/Terrain3D";
export type { Terrain3DProps } from "./components/Terrain3D";

export {
  buildTerrainGeometryData,
  computeBounds,
  computeTerrainStats,
  METERS_PER_DEG_LAT,
  projectLonLatToMeters,
} from "./lib/terrain";
export type { LocalPoint3D } from "./lib/terrain";

export {
  buildElevationColors,
  ELEVATION_COLOR_STOPS,
  elevationToRgb,
  hexToRgb01,
  interpolateColorRamp,
  normalizeElevation,
} from "./lib/colors";

export {
  CALC_ORIGIN,
  CALC_URL,
  cargarDemDesdeArchivo,
  importarDem,
  obtenerMalla3D,
} from "./api/calcApi";

export type {
  BBox,
  ColorStop,
  DemImportResponse,
  Malla3DResponse,
  TerrainBounds,
  TerrainGeometryData,
  TerrainStats,
} from "./types";
