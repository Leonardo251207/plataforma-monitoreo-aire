"""Rutas de validación geográfica y zonas de estudio (/api/v1/geo)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, status

from app.repositories.dem_store import store
from app.schemas.geo import (
    ValidarCoordenadasRequest,
    ValidarCoordenadasResponse,
    ZonaCreateRequest,
    ZonaResponse,
    ZonasListResponse,
)
from app.services.validacion_geo import validar_coordenadas, validar_poligono

router = APIRouter(prefix="/geo", tags=["Geografía"])


@router.post(
    "/validar-coordenadas",
    response_model=ValidarCoordenadasResponse,
    status_code=status.HTTP_200_OK,
)
def post_validar_coordenadas(payload: ValidarCoordenadasRequest) -> ValidarCoordenadasResponse:
    return validar_coordenadas(
        latitud=payload.latitud,
        longitud=payload.longitud,
        elevacion_msnm=payload.elevacionMsnm,
        poligono=payload.poligono,
    )


@router.post(
    "/zonas",
    response_model=ZonaResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_crear_zona(payload: ZonaCreateRequest) -> ZonaResponse:
    res = validar_poligono(payload.poligono)
    if not res.valido or res.bbox is None or res.area_km2 is None:
        raise HTTPException(
            status_code=422,
            detail=" ".join(res.errores),
        )

    creado_en = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    zona = ZonaResponse(
        id=str(uuid.uuid4()),
        nombre=payload.nombre.strip(),
        descripcion=payload.descripcion,
        poligono=payload.poligono,
        areaKm2=res.area_km2,
        bbox=res.bbox,
        creadoEn=creado_en,
    )
    store.save_zona(zona.model_dump())
    return zona


@router.get(
    "/zonas",
    response_model=ZonasListResponse,
    status_code=status.HTTP_200_OK,
)
def get_listar_zonas() -> ZonasListResponse:
    zonas = [ZonaResponse(**z) for z in store.list_zonas()]
    return ZonasListResponse(zonas=zonas)
