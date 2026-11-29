"""Aplicación FastAPI principal del motor de cálculo (T02)."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import API_PREFIX, APP_TITLE, APP_VERSION, SERVICE_NAME
from app.repositories.dem_store import ensure_data_dirs
from app.routes import calc, dem, geo


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    ensure_data_dirs()
    yield


app = FastAPI(
    title=APP_TITLE,
    version=APP_VERSION,
    lifespan=lifespan,
)

_cors_origin = os.getenv("CORS_ORIGIN", "http://localhost:5173").strip() or "http://localhost:5173"
_cors_origins = ["*"] if _cors_origin == "*" else [o.strip() for o in _cors_origin.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    # El frontend envía el JWT en el header Authorization, no en cookies.
    # Con origen comodín, credentials debe quedar desactivado (regla CORS).
    allow_credentials="*" not in _cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(geo.router, prefix=API_PREFIX)
app.include_router(dem.router, prefix=API_PREFIX)
app.include_router(calc.router, prefix=API_PREFIX)


@app.get("/health", tags=["Sistema"])
def health() -> dict[str, str]:
    return {"status": "ok", "service": SERVICE_NAME}
