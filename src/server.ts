import { createServer } from "node:http";
import { createApp } from "./app";
import { env } from "./config/env";
import { closeFirebaseAdmin, initializeFirebaseAdmin } from "./config/firebase";
import { logger } from "./config/logger";
import { prisma } from "./config/prisma";

initializeFirebaseAdmin();

const server = createServer(createApp());
let isShuttingDown = false;

server.listen(env.port, () => {
  logger.info("HTTP server started", { port: env.port, environment: env.nodeEnv });
});

function shutdown(signal: NodeJS.Signals): void {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  logger.info("Graceful shutdown started", { signal });

  const forceCloseTimer = setTimeout(() => {
    logger.error("Graceful shutdown timed out; closing open connections");
    server.closeAllConnections();
  }, env.shutdownTimeoutMs);
  forceCloseTimer.unref();

  server.close((error?: Error) => {
    clearTimeout(forceCloseTimer);
    void disconnectAfterServerClose(error);
  });
}

async function disconnectAfterServerClose(error?: Error): Promise<void> {
  let shutdownFailed = false;

  if (error) {
    logger.error("HTTP server shutdown failed", { errorName: error.name });
    shutdownFailed = true;
  }

  try {
    await prisma.$disconnect();
  } catch (disconnectError: unknown) {
    logger.error("Prisma client shutdown failed", {
      errorName: disconnectError instanceof Error ? disconnectError.name : "UnknownError"
    });
    shutdownFailed = true;
  }

  try {
    await closeFirebaseAdmin();
  } catch (firebaseError: unknown) {
    logger.error("Firebase Admin shutdown failed", {
      errorName: firebaseError instanceof Error ? firebaseError.name : "UnknownError"
    });
    shutdownFailed = true;
  }

  if (shutdownFailed) {
    process.exitCode = 1;
  }

  logger.info("HTTP server, Prisma client, and Firebase Admin stopped");
}

process.on("SIGINT", () => {
  shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  shutdown("SIGTERM");
});
