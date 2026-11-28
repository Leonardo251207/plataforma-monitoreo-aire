import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import {
  buildSeedDemGrid,
  generateHistoricalSeries,
  SEED_STATIONS,
  SEED_ZONE,
} from '../src/db/realistic-seed-data';

const prisma = new PrismaClient();

async function main() {
  const roles = [
    {
      nombre: 'Administrador',
      descripcion: 'Gestiona usuarios, estaciones de monitoreo y configuración general del sistema.',
      permisosJson: {
        usuarios: ['read', 'write', 'delete'],
        estaciones: ['read', 'write', 'delete'],
        mediciones: ['read', 'write', 'delete'],
        mapas: ['read', 'export'],
        umbrales: ['read', 'write'],
      },
    },
    {
      nombre: 'Tecnico',
      descripcion: 'Registra datos de monitoreo ambiental, importaciones CSV/Excel y variables meteorológicas.',
      permisosJson: {
        estaciones: ['read'],
        mediciones: ['read', 'write'],
        meteorologia: ['read', 'write'],
        geografia: ['read', 'write'],
      },
    },
    {
      nombre: 'Analista',
      descripcion: 'Consulta información, genera mapas 2D/3D por interpolación y realiza análisis comparativos y reportes.',
      permisosJson: {
        estaciones: ['read'],
        mediciones: ['read'],
        meteorologia: ['read'],
        mapas: ['read', 'generate', 'export'],
        reportes: ['read', 'generate'],
      },
    },
    {
      nombre: 'Consulta',
      descripcion: 'Visualiza mapas de contaminación, indicadores de calidad del aire y reportes públicos.',
      permisosJson: {
        estaciones: ['read'],
        mapas: ['read'],
        reportes: ['read'],
      },
    },
  ];

  for (const rol of roles) {
    await prisma.role.upsert({
      where: { nombre: rol.nombre },
      update: { descripcion: rol.descripcion, permisosJson: rol.permisosJson },
      create: rol,
    });
  }

  const defaultPassHash = await bcrypt.hash('Aire2026!', 10);

  const demoUsers = [
    { nombre: 'Leonardo (Admin)', email: 'admin@aire.local', rol: 'Administrador' },
    { nombre: 'Técnico Ambiental', email: 'tecnico@aire.local', rol: 'Tecnico' },
    { nombre: 'Ian (Analista)', email: 'analista@aire.local', rol: 'Analista' },
    { nombre: 'Santos (Consulta)', email: 'consulta@aire.local', rol: 'Consulta' },
  ];

  let adminId: string | null = null;
  for (const u of demoUsers) {
    const role = await prisma.role.findUniqueOrThrow({ where: { nombre: u.rol } });
    const user = await prisma.usuario.upsert({
      where: { email: u.email },
      update: {},
      create: {
        nombre: u.nombre,
        email: u.email,
        passwordHash: defaultPassHash,
        rolId: role.id,
        activo: true,
      },
    });
    if (u.rol === 'Administrador') adminId = user.id;
  }

  // Zona de estudio PostGIS (idempotente)
  const existingZone = await prisma.zonaEstudio.findFirst({
    where: { nombre: SEED_ZONE.nombre },
  });

  let zonaId: string;
  if (!existingZone) {
    const geojsonStr = JSON.stringify(SEED_ZONE.poligonoGeojson);
    const insertedZones = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO zonas_estudio (nombre, descripcion, poligono_geojson, geom, area_km2, creado_por)
      VALUES (
        ${SEED_ZONE.nombre},
        ${SEED_ZONE.descripcion},
        ${geojsonStr}::jsonb,
        ST_SetSRID(ST_GeomFromGeoJSON(${geojsonStr}), 4326),
        ${SEED_ZONE.areaKm2},
        ${adminId}::uuid
      )
      RETURNING id
    `;
    zonaId = insertedZones[0].id;
  } else {
    zonaId = existingZone.id;
  }

  // Modelo Digital de Elevación (DEM) 20x20
  const dem = buildSeedDemGrid();
  const existingDem = await prisma.modeloDem.findFirst({ where: { nombre: dem.nombre } });
  if (!existingDem) {
    await prisma.modeloDem.create({
      data: {
        zonaId,
        nombre: dem.nombre,
        formatoOrigen: dem.formatoOrigen,
        resolucionM: dem.resolucionM,
        filas: dem.filas,
        columnas: dem.columnas,
        bboxJson: dem.bboxJson,
        elevacionMin: dem.elevacionMin,
        elevacionMax: dem.elevacionMax,
        mallaElevacion: dem.mallaElevacion,
        subidoPor: adminId,
      },
    });
  }

  // Estaciones SINAICA
  const stationIdByCode = new Map<string, string>();
  for (const st of SEED_STATIONS) {
    const found = await prisma.estacionMonitoreo.findUnique({ where: { codigo: st.codigo } });
    if (found) {
      stationIdByCode.set(st.codigo, found.id);
    } else {
      const inserted = await prisma.$queryRaw<Array<{ id: string }>>`
        INSERT INTO estaciones_monitoreo (
          codigo, nombre, descripcion, ubicacion_texto, zona_id, latitud, longitud, elevacion_msnm, activa
        ) VALUES (
          ${st.codigo},
          ${st.nombre},
          ${st.descripcion},
          ${st.ubicacionTexto},
          ${zonaId}::uuid,
          ${st.latitud},
          ${st.longitud},
          ${st.elevacionMsnm},
          TRUE
        )
        RETURNING id
      `;
      stationIdByCode.set(st.codigo, inserted[0].id);
    }
  }

  // Series históricas de contaminantes y meteorología
  const { measurements, meteorology } = generateHistoricalSeries();

  await prisma.medicionContaminante.createMany({
    data: measurements.map((m) => ({
      estacionId: stationIdByCode.get(m.codigoEstacion)!,
      contaminante: m.contaminante,
      valor: m.valor,
      unidad: m.unidad,
      fechaHora: m.fechaHora,
      origen: 'csv',
      registradoPor: adminId,
    })),
    skipDuplicates: true,
  });

  await prisma.variableMeteorologica.createMany({
    data: meteorology.map((w) => ({
      estacionId: stationIdByCode.get(w.codigoEstacion)!,
      fechaHora: w.fechaHora,
      temperaturaC: w.temperaturaC,
      velocidadViento: w.velocidadViento,
      unidadViento: w.unidadViento,
      direccionGrados: w.direccionGrados,
      direccionCardinal: w.direccionCardinal,
      registradoPor: adminId,
    })),
    skipDuplicates: true,
  });

  console.log(
    `Seed T10 completo: 4 roles, 4 usuarios, 1 zona, 1 DEM 20x20, ${SEED_STATIONS.length} estaciones SINAICA, ${measurements.length} mediciones y ${meteorology.length} registros meteorológicos.`
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
