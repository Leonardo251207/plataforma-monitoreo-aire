"""
Esquemas de referencia para el Motor de Cálculo 3D e Interpolación (Ian - T02, T05, T09, T13).
Compatibles con FastAPI / Pydantic v2 y con contracts/openapi.json.
"""

from typing import List, Literal, Optional
from pydantic import BaseModel, Field

Contaminante = Literal["PM2.5", "PM10", "NO2", "SO2", "CO", "O3"]
MetodoInterpolacion = Literal["IDW", "KRIGING"]


class PuntoEstacion(BaseModel):
    estacionId: str
    codigo: Optional[str] = None
    latitud: float = Field(..., ge=-90.0, le=90.0)
    longitud: float = Field(..., ge=-180.0, le=180.0)
    elevacionMsnm: float = Field(..., ge=-500.0, le=9000.0)
    valorReal: float = Field(..., ge=0.0)


class InterpolacionRequest(BaseModel):
    zonaId: Optional[str] = None
    contaminante: Contaminante
    metodo: MetodoInterpolacion
    fechaHora: str
    resolucionGrid: int = Field(default=40, ge=10, le=200)
    potenciaIdw: float = Field(default=2.0, gt=0.0, le=6.0)
    variograma: Literal["spherical", "exponential", "gaussian"] = "spherical"
    estaciones: List[PuntoEstacion]


class CeldaInterpolada(BaseModel):
    latitud: float
    longitud: float
    elevacionMsnm: Optional[float] = None
    valorEstimado: float
    varianzaError: Optional[float] = None
    esEstimacion: bool = True


class EstadisticasInterpolacion(BaseModel):
    minimo: float
    maximo: float
    promedio: float
    puntoMaximo: dict


class InterpolacionResponse(BaseModel):
    contaminante: Contaminante
    metodo: MetodoInterpolacion
    fechaHora: str
    esEstimacion: bool = True
    estadisticas: EstadisticasInterpolacion
    celdas: List[CeldaInterpolada]
