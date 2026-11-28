-- ============================================================================
-- Datos Semilla Iniciales: 4 Roles del Sistema y Umbrales de Contaminación
-- Responsable T01: Leonardo
-- ============================================================================

INSERT INTO roles (nombre, descripcion, permisos_json) VALUES
(
    'Administrador',
    'Gestiona usuarios, estaciones de monitoreo y configuración general del sistema.',
    '{"usuarios": ["read", "write", "delete"], "estaciones": ["read", "write", "delete"], "mediciones": ["read", "write", "delete"], "mapas": ["read", "export"], "umbrales": ["read", "write"]}'::jsonb
),
(
    'Tecnico',
    'Registra datos de monitoreo ambiental, importaciones CSV/Excel y variables meteorológicas.',
    '{"estaciones": ["read"], "mediciones": ["read", "write"], "meteorologia": ["read", "write"], "geografia": ["read", "write"]}'::jsonb
),
(
    'Analista',
    'Consulta información, genera mapas 2D/3D por interpolación y realiza análisis comparativos y reportes.',
    '{"estaciones": ["read"], "mediciones": ["read"], "meteorologia": ["read"], "mapas": ["read", "generate", "export"], "reportes": ["read", "generate"]}'::jsonb
),
(
    'Consulta',
    'Visualiza mapas de contaminación, indicadores de calidad del aire y reportes públicos.',
    '{"estaciones": ["read"], "mapas": ["read"], "reportes": ["read"]}'::jsonb
)
ON CONFLICT (nombre) DO NOTHING;

-- Umbrales configurables basados en escalas estándar (colores estilo WAQI)
INSERT INTO umbrales_contaminacion (contaminante, nivel, valor_min, valor_max, unidad, color_hex, rango_valido_max) VALUES
-- PM2.5 (ug/m3)
('PM2.5', 'Bueno',            0.0,   12.0,  'ug/m3', '#009966', 1000.0),
('PM2.5', 'Moderado',         12.1,  35.4,  'ug/m3', '#FFDE33', 1000.0),
('PM2.5', 'Danino_Sensibles', 35.5,  55.4,  'ug/m3', '#FF9933', 1000.0),
('PM2.5', 'Danino',           55.5,  150.4, 'ug/m3', '#CC0033', 1000.0),
('PM2.5', 'Muy_Danino',       150.5, 250.4, 'ug/m3', '#660099', 1000.0),
('PM2.5', 'Peligroso',        250.5, 500.0, 'ug/m3', '#7E0023', 1000.0),

-- PM10 (ug/m3)
('PM10',  'Bueno',            0.0,   54.0,  'ug/m3', '#009966', 2000.0),
('PM10',  'Moderado',         54.1,  154.0, 'ug/m3', '#FFDE33', 2000.0),
('PM10',  'Danino_Sensibles', 154.1, 254.0, 'ug/m3', '#FF9933', 2000.0),
('PM10',  'Danino',           254.1, 354.0, 'ug/m3', '#CC0033', 2000.0),
('PM10',  'Muy_Danino',       354.1, 424.0, 'ug/m3', '#660099', 2000.0),
('PM10',  'Peligroso',        424.1, 604.0, 'ug/m3', '#7E0023', 2000.0),

-- NO2 (ug/m3)
('NO2',   'Bueno',            0.0,   40.0,  'ug/m3', '#009966', 2000.0),
('NO2',   'Moderado',         40.1,  100.0, 'ug/m3', '#FFDE33', 2000.0),
('NO2',   'Danino_Sensibles', 100.1, 200.0, 'ug/m3', '#FF9933', 2000.0),
('NO2',   'Danino',           200.1, 400.0, 'ug/m3', '#CC0033', 2000.0),

-- SO2 (ug/m3)
('SO2',   'Bueno',            0.0,   40.0,  'ug/m3', '#009966', 2000.0),
('SO2',   'Moderado',         40.1,  80.0,  'ug/m3', '#FFDE33', 2000.0),
('SO2',   'Danino_Sensibles', 80.1,  380.0, 'ug/m3', '#FF9933', 2000.0),
('SO2',   'Danino',           380.1, 800.0, 'ug/m3', '#CC0033', 2000.0),

-- CO (ppm)
('CO',    'Bueno',            0.0,   4.4,   'ppm',   '#009966', 100.0),
('CO',    'Moderado',         4.5,   9.4,   'ppm',   '#FFDE33', 100.0),
('CO',    'Danino_Sensibles', 9.5,   12.4,  'ppm',   '#FF9933', 100.0),
('CO',    'Danino',           12.5,  15.4,  'ppm',   '#CC0033', 100.0),

-- O3 (ug/m3)
('O3',    'Bueno',            0.0,   100.0, 'ug/m3', '#009966', 1000.0),
('O3',    'Moderado',         100.1, 160.0, 'ug/m3', '#FFDE33', 1000.0),
('O3',    'Danino_Sensibles', 160.1, 215.0, 'ug/m3', '#FF9933', 1000.0),
('O3',    'Danino',           215.1, 265.0, 'ug/m3', '#CC0033', 1000.0)
ON CONFLICT (contaminante, nivel) DO NOTHING;
