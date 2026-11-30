import type {
  DemImportResponse,
  InterpolacionRequest,
  InterpolacionResponse,
  Malla3DResponse,
} from "../types";

export const MAX_CELDAS_DEM = 400;

const viteEnv = (import.meta as { env?: ImportMetaEnv }).env;

export const CALC_URL = (
  viteEnv?.VITE_CALC_URL ?? "http://localhost:8000/api/v1"
).replace(/\/+$/, "");

function getCalcOrigin(baseUrl: string): string {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return baseUrl;
  }
}

export const CALC_ORIGIN = getCalcOrigin(CALC_URL);

function connectionErrorMessage(): string {
  return `No se pudo conectar con calc-engine en ${CALC_ORIGIN}. ¿Está levantado?`;
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string" && body.detail.trim().length > 0) {
      return body.detail;
    }
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      return body.detail
        .map((item) =>
          typeof item === "object" && item !== null && "msg" in item
            ? String((item as { msg: unknown }).msg)
            : JSON.stringify(item),
        )
        .join("; ");
    }
  } catch {
    // Fallback to HTTP status text
  }
  return `Error HTTP ${response.status} (${response.statusText || "Solicitud fallida"})`;
}

async function safeFetch(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(connectionErrorMessage());
    }
    throw err;
  }
}

function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}

export async function importarDem(
  archivo: File,
  nombre?: string,
  maxCeldas = 200,
): Promise<DemImportResponse> {
  const formData = new FormData();
  formData.append("archivo", archivo);
  formData.append("nombre", nombre?.trim() || stripExtension(archivo.name));
  formData.append("maxCeldas", String(maxCeldas));

  const response = await safeFetch(`${CALC_URL}/dem/importar`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new Error(`No se pudo importar el DEM: ${detail}`);
  }

  return (await response.json()) as DemImportResponse;
}

export async function obtenerMalla3D(demId: string): Promise<Malla3DResponse> {
  const response = await safeFetch(
    `${CALC_URL}/dem/${encodeURIComponent(demId)}/malla-3d`,
  );

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new Error(`No se pudo obtener la malla 3D: ${detail}`);
  }

  return (await response.json()) as Malla3DResponse;
}

export async function cargarDemDesdeArchivo(
  archivo: File,
  nombre?: string,
  maxCeldas = 200,
): Promise<{ dem: DemImportResponse; malla: Malla3DResponse }> {
  const dem = await importarDem(archivo, nombre, maxCeldas);
  const malla = await obtenerMalla3D(dem.id);
  return { dem, malla };
}

export async function interpolar(
  payload: InterpolacionRequest,
): Promise<InterpolacionResponse> {
  const response = await safeFetch(`${CALC_URL}/calc/interpolar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new Error(`No se pudo interpolar: ${detail}`);
  }

  return (await response.json()) as InterpolacionResponse;
}
