import "dotenv/config";
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const DATABASE_URL =
  process.env.DATABASE_URL || "postgresql://postgres@localhost:5432/authservice";

// Create adapter
const adapter = new PrismaPg({
  connectionString: DATABASE_URL,
});

// Create Prisma client
export const prisma = new PrismaClient({
  adapter,
  log:
    process.env.NODE_ENV === "development"
      ? ["query", "warn", "error"]
      : ["error"],
});

/**
 * Connect to PostgreSQL (Prisma)
 */
export const connectDBPrisma= async (): Promise<void> => {
  try {
    if (!DATABASE_URL) {
      console.error("DATABASE_URL is not defined in environment variables");
      process.exit(1);
    }

    await prisma.$connect();
    console.log("✅ PostgreSQL connected successfully");
  } catch (error) {
    console.error("❌ Error connecting to PostgreSQL:", error);
    process.exit(1);
  }

  process.on("SIGINT", async () => {
    console.warn("⚠️ PostgreSQL disconnecting...");
    await prisma.$disconnect();
    process.exit(0);
  });

  process.on("SIGTERM", async () => {
    console.warn("⚠️ PostgreSQL shutting down...");
    await prisma.$disconnect();
    process.exit(0);
  });
};
