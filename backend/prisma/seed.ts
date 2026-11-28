import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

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

  for (const u of demoUsers) {
    const role = await prisma.role.findUniqueOrThrow({ where: { nombre: u.rol } });
    await prisma.usuario.upsert({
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
  }

  console.log('Seed RF-10 completado: 4 roles y 4 usuarios demo listos (password: Aire2026!)');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
