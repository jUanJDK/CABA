
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env"), });

const bcrypt = require("bcrypt");
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");

// Verificar que exista la conexión a la base de datos
if (!process.env.DATABASE_URL) {
  console.error("Error: No se encontró DATABASE_URL en el archivo .env");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const initialReagentCategories = [
    'Ácidos',
    'Bases',
    'Sales e inorgánicos',
    'Solventes',
    'Indicadores y titulantes',
    'Reactivos colorimétricos',
    'Estándares y buffers',
    'Medios de cultivo',
    'Microbiología: diluyentes y tinciones',
    'Enzimas',
  ];
  const normalizeCategory = (name) => name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase('es');
  const existingCategories = await prisma.categoriaReactivo.findMany({ select: { nombre: true } });
  const existingNames = new Set(existingCategories.map(({ nombre }) => normalizeCategory(nombre)));
  const categoriesToCreate = initialReagentCategories
    .filter((nombre) => !existingNames.has(normalizeCategory(nombre)))
    .map((nombre) => ({ nombre }));
  if (categoriesToCreate.length > 0) {
    await prisma.categoriaReactivo.createMany({ data: categoriesToCreate, skipDuplicates: true });
  }

  const email = "admin@lab.com";
  const password = process.env.ADMIN_PASSWORD;

  if (!password) {
    throw new Error("No se ha configurado ADMIN_PASSWORD en el archivo .env");
  }

  // Comprobar si el administrador ya existe
  const existing = await prisma.user.findUnique({
    where: { email },
  });

  if (existing) {
    console.log("El usuario administrador ya existe. No se realizaron cambios.");
    return;
  }

  if (password.length < 10) {
    throw new Error("ADMIN_PASSWORD debe tener al menos 10 caracteres para crear el administrador");
  }

  // Encriptar la contraseña
  const passwordHash = await bcrypt.hash(password, 10);

  // Crear el administrador
  await prisma.user.create({
    data: {
      fullName: "Administrador UTM",
      email,
      passwordHash,
      role: "ADMIN",
    },
  });

  console.log("Usuario administrador creado correctamente.");
}

main()
  .catch((error) => {
    console.error("Error al crear el administrador:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
