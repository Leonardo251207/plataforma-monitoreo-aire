"""Almacenamiento thread-safe en memoria y disco para DEMs y zonas de estudio."""

from __future__ import annotations

import json
import re
import threading
from pathlib import Path
from typing import Any

from app.config import DATA_DIR, DEM_DATA_DIR

_SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")


def ensure_data_dirs(base_dem_dir: Path = DEM_DATA_DIR) -> None:
    """Crea los directorios de datos en runtime si no existen."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    base_dem_dir.mkdir(parents=True, exist_ok=True)


class DemStore:
    """Repositorio en memoria + persistencia JSON en disco para DEMs y zonas."""

    def __init__(self, dem_dir: Path = DEM_DATA_DIR) -> None:
        self._dem_dir = dem_dir
        self._lock = threading.Lock()
        self._dems: dict[str, dict[str, Any]] = {}
        self._zonas: dict[str, dict[str, Any]] = {}

    def _dem_path(self, dem_id: str) -> Path | None:
        if not _SAFE_ID_RE.match(dem_id):
            return None
        return self._dem_dir / f"{dem_id}.json"

    def save_dem(self, dem_record: dict[str, Any]) -> None:
        dem_id = str(dem_record["id"])
        path = self._dem_path(dem_id)
        with self._lock:
            self._dems[dem_id] = dem_record
            if path is not None:
                self._dem_dir.mkdir(parents=True, exist_ok=True)
                path.write_text(
                    json.dumps(dem_record, ensure_ascii=False),
                    encoding="utf-8",
                )

    def get_dem(self, dem_id: str) -> dict[str, Any] | None:
        with self._lock:
            if dem_id in self._dems:
                return self._dems[dem_id]

            path = self._dem_path(dem_id)
            if path is not None and path.is_file():
                try:
                    data = json.loads(path.read_text(encoding="utf-8"))
                except (OSError, json.JSONDecodeError):
                    return None
                self._dems[dem_id] = data
                return data
            return None

    def save_zona(self, zona_record: dict[str, Any]) -> None:
        zona_id = str(zona_record["id"])
        with self._lock:
            self._zonas[zona_id] = zona_record

    def list_zonas(self) -> list[dict[str, Any]]:
        with self._lock:
            return list(self._zonas.values())

    def clear_memory(self) -> None:
        """Limpia la caché en memoria (útil para pruebas)."""
        with self._lock:
            self._dems.clear()
            self._zonas.clear()


store = DemStore()
