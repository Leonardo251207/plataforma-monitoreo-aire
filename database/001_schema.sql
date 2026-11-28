-- ============================================================================
-- Esquema Base PostgreSQL + PostGIS
-- Proyecto: Plataforma Web de Monitoreo de Contaminación del Aire (RF-01 a RF-10)
-- Responsable T01: Leonardo
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. RF-10: Administración y Seguridad (Roles y Usuarios)
-- ----------------------------------------------------------------------------
CREATE TABLE roles (
    id              SERIAL PRIMARY KEY,
    nombre          VARCHAR(30) NOT NULL UNIQUE CHECK (nombre IN ('Administrador', 'Tecnico', 'Analista', 'Consulta')),
    descripcion     TEXT NOT NULL,
    permisos_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE usuarios (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre          VARCHAR(120) NOT NULL,
    email           VARCHAR(160) NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    rol_id          INTEGER NOT NULL REFERENCES roles(id) ON UPDATE CASCADE,
    activo          BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_acceso   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_usuarios_rol ON usuarios(rol_id);

-- ----------------------------------------------------------------------------
-- 2. RF-01: Gestión de Información Geográfica (Zonas, Puntos y Validación)
-- ----------------------------------------------------------------------------
CREATE TABLE zonas_estudio (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre          VARCHAR(120) NOT NULL,
    descripcion     TEXT,
    poligono_geojson JSONB NOT NULL,
    geom            GEOMETRY(Polygon, 4326) NOT NULL,
    area_km2        DOUBLE PRECISION,
    creado_por      UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_zonas_estudio_geom ON zonas_estudio USING GIST(geom);

CREATE TABLE puntos_geograficos (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    zona_id         UUID REFERENCES zonas_estudio(id) ON DELETE CASCADE,
    etiqueta        VARCHAR(120),
    latitud         DOUBLE PRECISION NOT NULL CHECK (latitud BETWEEN -90.0 AND 90.0),
    longitud        DOUBLE PRECISION NOT NULL CHECK (longitud BETWEEN -180.0 AND 180.0),
    elevacion_msnm  DOUBLE PRECISION NOT NULL CHECK (elevacion_msnm BETWEEN -500.0 AND 9000.0),
    geom            GEOMETRY(PointZ, 4326) GENERATED ALWAYS AS (
                        ST_SetSRID(ST_MakePoint(longitud, latitud, elevacion_msnm), 4326)
                    ) STORED,
    origen_archivo  VARCHAR(40) NOT NULL DEFAULT 'manual' CHECK (origen_archivo IN ('manual', 'csv', 'excel', 'geojson')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_puntos_geo_geom ON puntos_geograficos USING GIST(geom);
CREATE INDEX idx_puntos_geo_zona ON puntos_geograficos(zona_id);

-- ----------------------------------------------------------------------------
-- 3. RF-02: Modelos Digitales de Elevación (DEM) y Terreno 3D
-- ----------------------------------------------------------------------------
CREATE TABLE modelos_dem (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    zona_id         UUID REFERENCES zonas_estudio(id) ON DELETE SET NULL,
    nombre          VARCHAR(140) NOT NULL,
    formato_origen  VARCHAR(30) NOT NULL CHECK (formato_origen IN ('geotiff', 'asc', 'csv', 'json', 'xyz')),
    resolucion_m    DOUBLE PRECISION NOT NULL CHECK (resolucion_m > 0),
    filas           INTEGER NOT NULL CHECK (filas > 1),
    columnas        INTEGER NOT NULL CHECK (columnas > 1),
    bbox_json       JSONB NOT NULL, -- {minLat, maxLat, minLon, maxLon}
    elevacion_min   DOUBLE PRECISION NOT NULL,
    elevacion_max   DOUBLE PRECISION NOT NULL,
    malla_elevacion JSONB NOT NULL, -- matriz 2D o arreglo de elevaciones procesado
    subido_por      UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. RF-03: Gestión de Estaciones de Monitoreo
-- ----------------------------------------------------------------------------
CREATE TABLE estaciones_monitoreo (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo          VARCHAR(32) NOT NULL UNIQUE,
    nombre          VARCHAR(140) NOT NULL,
    descripcion     TEXT,
    ubicacion_texto VARCHAR(200) NOT NULL,
    zona_id         UUID REFERENCES zonas_estudio(id) ON DELETE SET NULL,
    latitud         DOUBLE PRECISION NOT NULL CHECK (latitud BETWEEN -90.0 AND 90.0),
    longitud        DOUBLE PRECISION NOT NULL CHECK (longitud BETWEEN -180.0 AND 180.0),
    elevacion_msnm  DOUBLE PRECISION NOT NULL CHECK (elevacion_msnm BETWEEN -500.0 AND 9000.0),
    geom            GEOMETRY(PointZ, 4326) GENERATED ALWAYS AS (
                        ST_SetSRID(ST_MakePoint(longitud, latitud, elevacion_msnm), 4326)
                    ) STORED,
    activa          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_estaciones_geom ON estaciones_monitoreo USING GIST(geom);
CREATE INDEX idx_estaciones_activa ON estaciones_monitoreo(activa);

-- ----------------------------------------------------------------------------
-- 5. RF-04: Registro de Concentraciones de Contaminantes Atmosféricos
-- ----------------------------------------------------------------------------
CREATE TABLE mediciones_contaminantes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    estacion_id     UUID NOT NULL REFERENCES estaciones_monitoreo(id) ON DELETE CASCADE,
    contaminante    VARCHAR(10) NOT NULL CHECK (contaminante IN ('PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3')),
    valor           DOUBLE PRECISION NOT NULL CHECK (valor >= 0.0),
    unidad          VARCHAR(10) NOT NULL CHECK (unidad IN ('ug/m3', 'ppm')),
    fecha_hora      TIMESTAMPTZ NOT NULL,
    origen          VARCHAR(20) NOT NULL DEFAULT 'manual' CHECK (origen IN ('manual', 'csv', 'excel')),
    registrado_por  UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (estacion_id, contaminante, fecha_hora)
);

CREATE INDEX idx_mediciones_est_fecha ON mediciones_contaminantes(estacion_id, fecha_hora DESC);
CREATE INDEX idx_mediciones_cont_fecha ON mediciones_contaminantes(contaminante, fecha_hora DESC);

-- ----------------------------------------------------------------------------
-- 6. RF-05: Registro de Variables Meteorológicas
-- ----------------------------------------------------------------------------
CREATE TABLE variables_meteorologicas (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    estacion_id         UUID NOT NULL REFERENCES estaciones_monitoreo(id) ON DELETE CASCADE,
    fecha_hora          TIMESTAMPTZ NOT NULL,
    temperatura_c       DOUBLE PRECISION NOT NULL CHECK (temperatura_c BETWEEN -60.0 AND 65.0),
    velocidad_viento    DOUBLE PRECISION NOT NULL CHECK (velocidad_viento >= 0.0 AND velocidad_viento <= 250.0),
    unidad_viento       VARCHAR(6) NOT NULL DEFAULT 'km/h' CHECK (unidad_viento IN ('m/s', 'km/h')),
    direccion_grados    DOUBLE PRECISION NOT NULL CHECK (direccion_grados >= 0.0 AND direccion_grados < 360.0),
    direccion_cardinal  VARCHAR(3) NOT NULL CHECK (direccion_cardinal IN ('N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO')),
    registrado_por      UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (estacion_id, fecha_hora)
);

CREATE INDEX idx_meteo_est_fecha ON variables_meteorologicas(estacion_id, fecha_hora DESC);

-- ----------------------------------------------------------------------------
-- 7. RF-04.10 & RF-07.2: Rangos Configurables y Umbrales de Contaminación
-- ----------------------------------------------------------------------------
CREATE TABLE umbrales_contaminacion (
    id              SERIAL PRIMARY KEY,
    contaminante    VARCHAR(10) NOT NULL CHECK (contaminante IN ('PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3')),
    nivel           VARCHAR(30) NOT NULL CHECK (nivel IN ('Bueno', 'Moderado', 'Danino_Sensibles', 'Danino', 'Muy_Danino', 'Peligroso')),
    valor_min       DOUBLE PRECISION NOT NULL CHECK (valor_min >= 0.0),
    valor_max       DOUBLE PRECISION NOT NULL CHECK (valor_max > valor_min),
    unidad          VARCHAR(10) NOT NULL CHECK (unidad IN ('ug/m3', 'ppm')),
    color_hex       CHAR(7) NOT NULL,
    rango_valido_max DOUBLE PRECISION NOT NULL,
    UNIQUE (contaminante, nivel)
);

-- ----------------------------------------------------------------------------
-- 8. RF-06.7 & RF-07: Registro de Interpolaciones Espaciales (Estimaciones)
-- ----------------------------------------------------------------------------
CREATE TABLE ejecuciones_interpolacion (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    zona_id         UUID REFERENCES zonas_estudio(id) ON DELETE SET NULL,
    contaminante    VARCHAR(10) NOT NULL CHECK (contaminante IN ('PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3')),
    metodo          VARCHAR(12) NOT NULL CHECK (metodo IN ('IDW', 'KRIGING')),
    fecha_hora      TIMESTAMPTZ NOT NULL,
    parametros_json JSONB NOT NULL DEFAULT '{}'::jsonb, -- ej. {power: 2, variogram: 'spherical'}
    es_estimacion   BOOLEAN NOT NULL DEFAULT TRUE,       -- distingue estimaciones de mediciones reales
    estadisticas_json JSONB NOT NULL,                    -- {min, max, promedio, zonas_criticas}
    malla_resultado JSONB NOT NULL,                      -- matriz interpolada (lat, lon, valor_estimado, varianza)
    generado_por    UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_interp_cont_fecha ON ejecuciones_interpolacion(contaminante, fecha_hora DESC);

-- ----------------------------------------------------------------------------
-- 9. RF-09: Historial de Reportes Generados
-- ----------------------------------------------------------------------------
CREATE TABLE reportes_generados (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo_reporte    VARCHAR(40) NOT NULL CHECK (tipo_reporte IN ('por_contaminante', 'por_estacion', 'zonas_criticas', 'mapa_exportado')),
    formato         VARCHAR(10) NOT NULL CHECK (formato IN ('PDF', 'PNG', 'CSV')),
    filtros_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    generado_por    UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
