"""Esquemas Pydantic para interpolación espacial IDW y Kriging (T09)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.config import (
    DEFAULT_POTENCIA_IDW,
    DEFAULT_RESOLUCION_GRID,
    ELEV_MAX,
    ELEV_MIN,
    LAT_MAX,
    LAT_MIN,
    LON_MAX,
    LON_MIN,
    MAX_POTENCIA_IDW,
    MAX_RESOLUCION_GRID,
    MIN_RESOLUCION_GRID,
)
from app.schemas.geo import BBox

Contaminante = Literal["PM2.5", "PM10", "NO2", "SO2", "CO", "O3"]
MetodoInterpolacion = Literal["IDW", "KRIGING"]
TipoVariograma = Literal["spherical", "exponential", "gaussian"]


class PuntoEstacion(BaseModel):
    estacionId: str = Field(..., min_length=1)
    codigo: str | None = None
    latitud: float = Field(..., ge=LAT_MIN, le=LAT_MAX, allow_inf_nan=False)
    longitud: float = Field(..., ge=LON_MIN, le=LON_MAX, allow_inf_nan=False)
    elevacionMsnm: float = Field(..., ge=ELEV_MIN, le=ELEV_MAX, allow_inf_nan=False)
    valorReal: float = Field(..., ge=0.0, allow_inf_nan=False)


class InterpolacionRequest(BaseModel):
    zonaId: str | None = None
    contaminante: Contaminante
    metodo: MetodoInterpolacion
    fechaHora: str
    resolucionGrid: int = Field(
        default=DEFAULT_RESOLUCION_GRID,
        ge=MIN_RESOLUCION_GRID,
        le=MAX_RESOLUCION_GRID,
    )
    potenciaIdw: float = Field(
        default=DEFAULT_POTENCIA_IDW,
        gt=0.0,
        le=MAX_POTENCIA_IDW,
        allow_inf_nan=False,
    )
    variograma: TipoVariograma = "spherical"
    estaciones: list[PuntoEstacion]
    bbox: BBox | None = None


class CeldaInterpolada(BaseModel):
    latitud: float
    longitud: float
    elevacionMsnm: float | None = None
    valorEstimado: float
    varianzaError: float | None = None
    esEstimacion: Literal[True] = True


class PuntoMaximo(BaseModel):
    latitud: float
    longitud: float
    valor: float


class EstadisticasInterpolacion(BaseModel):
    minimo: float
    maximo: float
    promedio: float
    puntoMaximo: PuntoMaximo


class ModeloVariograma(BaseModel):
    tipo: TipoVariograma
    nugget: float
    sill: float
    rango: float
    pares: int
    ajustado: bool


class InterpolacionResponse(BaseModel):
    contaminante: Contaminante
    metodo: MetodoInterpolacion
    fechaHora: str
    esEstimacion: Literal[True] = True
    estadisticas: EstadisticasInterpolacion
    celdas: list[CeldaInterpolada]
    bbox: BBox
    filas: int
    columnas: int
    resolucionGrid: int
    estacionesUsadas: int
    modeloVariograma: ModeloVariograma | None = None
    advertencias: list[str] = Field(default_factory=list)
