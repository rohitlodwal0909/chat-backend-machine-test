import { logger } from "../src/config/logger";
import { prisma } from "../src/config/prisma";

interface DemoUser {
  id: string;
  name: string;
  email: string;
}

const demoUsers: readonly DemoUser[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Demo Alice",
    email: "alice@example.com"
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Demo Bob",
    email: "bob@example.com"
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    name: "Demo Charlie",
    email: "charlie@example.com"
  }
];

async function seed(): Promise<void> {
  try {
    for (const user of demoUsers) {
      await prisma.user.upsert({
        where: { id: user.id },
        create: user,
        update: { name: user.name, email: user.email }
      });
    }

    logger.info("Demo user seed completed", { userCount: demoUsers.length });
  } catch (error: unknown) {
    logger.error("Demo user seed failed", {
      errorName: error instanceof Error ? error.name : "UnknownError"
    });
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void seed();
