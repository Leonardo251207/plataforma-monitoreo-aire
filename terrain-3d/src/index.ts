export { Terrain3D } from "./components/Terrain3D";
export type { Terrain3DProps } from "./components/Terrain3D";

export {
  buildTerrainGeometryData,
  computeBounds,
  computeTerrainCenter,
  computeTerrainStats,
  METERS_PER_DEG_LAT,
  projectLonLatToMeters,
  sampleDemElevation,
  unprojectMetersToLonLat,
} from "./lib/terrain";
export type { LocalPoint3D } from "./lib/terrain";

export {
  buildContaminationColors,
  buildElevationColors,
  CONTAMINANT_UNITS,
  CONTAMINATION_COLOR_STOPS,
  contaminationToHex,
  contaminationToRgb,
  ELEVATION_COLOR_STOPS,
  elevationToRgb,
  getContaminantUnit,
  hexToRgb01,
  interpolateColorRamp,
  normalizeElevation,
  rgb01ToHex,
} from "./lib/colors";

export {
  buildContaminationGrid,
  buildContaminationTextureData,
  buildOverlayUvs,
  buildStationMarkers,
  sampleGridAt,
} from "./lib/overlay";

export { applyHillshadeToColors, buildHillshade } from "./lib/hillshade";

export { createNoiseField, createNoiseTexture } from "./lib/texture";

export {
  CALC_ORIGIN,
  CALC_URL,
  cargarDemDesdeArchivo,
  importarDem,
  interpolar,
  MAX_CELDAS_DEM,
  obtenerMalla3D,
} from "./api/calcApi";

export type {
  BBox,
  CapaContaminacion,
  CeldaHoverInfo,
  CeldaInterpolada,
  ColorStop,
  Contaminante,
  DemImportResponse,
  EstacionOverlay,
  EstadisticasInterpolacion,
  InterpolacionRequest,
  InterpolacionResponse,
  Malla3DResponse,
  MetodoInterpolacion,
  ModeloVariograma,
  PuntoEstacion,
  PuntoMaximo,
  Terrain3DOverlayProps,
  TerrainBounds,
  TerrainGeometryData,
  TerrainStats,
  TipoVariograma,
} from "./types";
