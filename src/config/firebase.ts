import {
  applicationDefault,
  deleteApp,
  getApps,
  initializeApp,
  type App
} from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { env } from "./env";

const firebaseAppName = "chat-backend";

export function initializeFirebaseAdmin(): App {
  if (env.nodeEnv === "test" && !env.firestoreEmulatorHost) {
    throw new Error("Firebase Admin tests require FIRESTORE_EMULATOR_HOST");
  }

  const existingApp = getApps().find((app) => app.name === firebaseAppName);
  if (existingApp) {
    return existingApp;
  }

  return initializeApp(
    {
      credential: applicationDefault(),
      ...(env.firebaseProjectId ? { projectId: env.firebaseProjectId } : {})
    },
    firebaseAppName
  );
}

export function getFirestoreClient(): Firestore {
  return getFirestore(initializeFirebaseAdmin());
}

export async function closeFirebaseAdmin(): Promise<void> {
  const app = getApps().find((candidate) => candidate.name === firebaseAppName);
  if (app) {
    await deleteApp(app);
  }
}
