import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { closeFirebaseAdmin } from "../config/firebase";
import { env } from "../config/env";
import { logger } from "../config/logger";
import { getFirebaseFailure } from "../errors/firebase-error";
import {
  lastSeenDocumentRef,
  messageDocumentRef,
  readReceiptDocumentRef
} from "../firestore/references";
import { FirestoreRepository } from "../repositories/firestore.repository";

function safeErrorDiagnostics(error: unknown): {
  errorName: string;
  diagnostic: string;
  firebaseCode?: number | string;
} {
  const firebaseFailure = getFirebaseFailure(error);

  if (firebaseFailure) {
    return {
      errorName: error instanceof Error ? error.name : "UnknownError",
      diagnostic:
        "Check FIREBASE_PROJECT_ID, the ADC file permissions, and Firestore access for this project.",
      ...(firebaseFailure.code !== undefined ? { firebaseCode: firebaseFailure.code } : {})
    };
  }

  if (error instanceof TypeError && error.message.startsWith("Firestore field ")) {
    return {
      errorName: error.name,
      diagnostic: "A Firestore document did not match the strict Phase 3 document model."
    };
  }

  return {
    errorName: error instanceof Error ? error.name : "UnknownError",
    diagnostic:
      "Check Zod environment validation and Firebase Admin initialization; provider error text is suppressed."
  };
}

async function verifyFirestoreConnectivity(): Promise<void> {
  if (env.nodeEnv === "production") {
    logger.error("Firestore connectivity verification is disabled", {
      diagnostic: "Run the probe with NODE_ENV=development and a development Firebase project."
    });
    process.exitCode = 1;
    return;
  }

  if (!env.firestoreEmulatorHost && !env.firestoreAllowCloudConnectivityCheck) {
    logger.error("Firestore connectivity verification is disabled", {
      diagnostic:
        "Set FIRESTORE_ALLOW_CLOUD_CONNECTIVITY_CHECK=true for a development project, or configure the emulator."
    });
    process.exitCode = 1;
    return;
  }

  const chatId = `phase3-connectivity-${randomUUID()}`;
  const userId = randomUUID();
  const probeMessageId = randomUUID();
  const repository = new FirestoreRepository();
  let messageId: string | undefined = probeMessageId;
  let verificationError: unknown;
  let cleanupFailed = false;

  try {
    messageId = await repository.createMessage(
      {
        chatId,
        senderId: userId,
        text: "Firestore connectivity probe"
      },
      probeMessageId
    );

    const message = await repository.getMessage(chatId, messageId);
    if (!message || !(message.createdAt instanceof Timestamp)) {
      throw new Error("Firestore message verification failed");
    }

    await repository.setReadReceipt(chatId, messageId, userId);
    const readReceipt = await repository.getReadReceipt(chatId, messageId, userId);
    if (!readReceipt || !(readReceipt.readAt instanceof Timestamp)) {
      throw new Error("Firestore read receipt verification failed");
    }

    await repository.setLastSeen(chatId, userId, messageId, message.createdAt);
    const lastSeen = await repository.getLastSeen(chatId, userId);
    if (
      !lastSeen ||
      !(lastSeen.messageCreatedAt instanceof Timestamp) ||
      !(lastSeen.updatedAt instanceof Timestamp)
    ) {
      throw new Error("Firestore last-seen verification failed");
    }
  } catch (error: unknown) {
    verificationError = error;
  } finally {
    if (messageId) {
      const cleanupResults = await Promise.allSettled([
        readReceiptDocumentRef(chatId, messageId, userId).delete(),
        lastSeenDocumentRef(chatId, userId).delete(),
        messageDocumentRef(chatId, messageId).delete()
      ]);
      cleanupFailed = cleanupResults.some((result) => result.status === "rejected");
    }

    try {
      await closeFirebaseAdmin();
    } catch {
      cleanupFailed = true;
    }
  }

  if (verificationError !== undefined || cleanupFailed) {
    logger.error("Firestore connectivity verification failed", {
      ...(verificationError !== undefined ? safeErrorDiagnostics(verificationError) : {}),
      cleanupFailed
    });
    process.exitCode = 1;
    return;
  }

  logger.info("Firestore connectivity verified", {
    target: env.firestoreEmulatorHost ? "emulator" : "development-project",
    temporaryDataCleaned: true
  });
}

void verifyFirestoreConnectivity().catch(async (error: unknown) => {
  logger.error("Firestore connectivity verification could not start", safeErrorDiagnostics(error));
  try {
    await closeFirebaseAdmin();
  } catch {
    logger.error("Firebase Admin cleanup after verification failure did not complete");
  }
  process.exitCode = 1;
});
