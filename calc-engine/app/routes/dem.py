"""Rutas de importación DEM y generación de malla 3D (/api/v1/dem)."""

from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status

from app.config import DEFAULT_MAX_CELDAS
from app.repositories.dem_store import store
from app.schemas.dem import DemImportResponse, Malla3DResponse
from app.schemas.geo import BBox
from app.services.dem_parser import DemValidationError, procesar_dem
from app.services.malla import generar_malla_3d

router = APIRouter(prefix="/dem", tags=["DEM"])


@router.post(
    "/importar",
    response_model=DemImportResponse,
    status_code=status.HTTP_201_CREATED,
)
async def post_importar_dem(
    archivo: UploadFile = File(...),
    nombre: str | None = Form(default=None),
    formato: str = Form(default="auto"),
    poligono: str | None = Form(default=None),
    maxCeldas: int = Form(default=DEFAULT_MAX_CELDAS),
    crs: str | None = Form(default=None),
) -> DemImportResponse:
    contenido = await archivo.read()
    try:
        resultado = procesar_dem(
            contenido=contenido,
            nombre_archivo=archivo.filename or "dem",
            nombre=nombre,
            formato=formato,
            poligono_raw=poligono,
            max_celdas=maxCeldas,
            crs=crs,
        )
    except DemValidationError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    store.save_dem(resultado.model_dump())
    return resultado


@router.get(
    "/{dem_id}/malla-3d",
    response_model=Malla3DResponse,
    status_code=status.HTTP_200_OK,
)
def get_malla_3d(dem_id: str) -> Malla3DResponse:
    registro = store.get_dem(dem_id)
    if registro is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró un DEM con el id '{dem_id}'.",
        )

    bbox = BBox(**registro["bbox"])
    vertices, indices = generar_malla_3d(registro["malla"], bbox)

    return Malla3DResponse(
        id=registro["id"],
        nombre=registro["nombre"],
        filas=registro["filas"],
        columnas=registro["columnas"],
        bbox=bbox,
        resolucionM=registro["resolucionM"],
        elevacionMin=registro["elevacionMin"],
        elevacionMax=registro["elevacionMax"],
        vertices=vertices,
        indices=indices,
    )
