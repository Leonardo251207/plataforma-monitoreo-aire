"""Esquemas Pydantic para validación geográfica y zonas de estudio."""

from typing import Any

from pydantic import BaseModel, Field


class BBox(BaseModel):
    minLon: float
    minLat: float
    maxLon: float
    maxLat: float


class PuntoGeoResponse(BaseModel):
    latitud: float | None = None
    longitud: float | None = None
    elevacionMsnm: float | None = None


class ValidarCoordenadasRequest(BaseModel):
    latitud: float
    longitud: float
    elevacionMsnm: float | None = None
    poligono: dict[str, Any] | None = None


class ValidarCoordenadasResponse(BaseModel):
    valido: bool
    errores: list[str] = Field(default_factory=list)
    advertencias: list[str] = Field(default_factory=list)
    punto: PuntoGeoResponse
    dentroDeZona: bool | None = None
    areaKm2: float | None = None


class ZonaCreateRequest(BaseModel):
    nombre: str = Field(..., min_length=1, max_length=200)
    descripcion: str | None = None
    poligono: dict[str, Any]


class ZonaResponse(BaseModel):
    id: str
    nombre: str
    descripcion: str | None = None
    poligono: dict[str, Any]
    areaKm2: float
    bbox: BBox
    creadoEn: str


class ZonasListResponse(BaseModel):
    zonas: list[ZonaResponse]
