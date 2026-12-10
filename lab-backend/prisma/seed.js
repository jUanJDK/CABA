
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
