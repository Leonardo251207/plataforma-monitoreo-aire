"""Rutas de cálculo e interpolación espacial (/api/v1/calc)."""

from __future__ import annotations

from fastapi import APIRouter, status

from app.schemas.interpolacion import InterpolacionRequest, InterpolacionResponse
from app.services.interpolacion import ejecutar_interpolacion

router = APIRouter(prefix="/calc", tags=["Interpolación"])


@router.post(
    "/interpolar",
    response_model=InterpolacionResponse,
    status_code=status.HTTP_200_OK,
)
def post_interpolar(payload: InterpolacionRequest) -> InterpolacionResponse:
    """Ejecuta interpolación espacial IDW o Kriging Ordinario y devuelve la malla."""
    return ejecutar_interpolacion(payload)
