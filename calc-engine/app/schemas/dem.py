"""Esquemas Pydantic para importación DEM y malla 3D."""

from pydantic import BaseModel, Field

from app.schemas.geo import BBox


class DemImportResponse(BaseModel):
    id: str
    nombre: str
    formatoOrigen: str
    filas: int
    columnas: int
    filasOriginales: int
    columnasOriginales: int
    bbox: BBox
    resolucionM: float
    elevacionMin: float
    elevacionMax: float
    malla: list[list[float | None]]
    advertencias: list[str] = Field(default_factory=list)
    porcentajeDentroZona: float | None = None


class Malla3DResponse(BaseModel):
    id: str
    nombre: str
    filas: int
    columnas: int
    bbox: BBox
    resolucionM: float
    elevacionMin: float
    elevacionMax: float
    vertices: list[float]
    indices: list[int]
