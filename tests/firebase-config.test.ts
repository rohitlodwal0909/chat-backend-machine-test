import { getApps } from "firebase-admin/app";
import {
  closeFirebaseAdmin,
  getFirestoreClient,
  initializeFirebaseAdmin
} from "../src/config/firebase";
import { parseEnvironment } from "../src/config/env";

const databaseUrl = "mysql://test:test@127.0.0.1:3307/test";

describe("Firebase environment configuration", () => {
  it("accepts an external Application Default Credentials file path", () => {
    const parsed = parseEnvironment({
      DATABASE_URL: databaseUrl,
      NODE_ENV: "development",
      FIREBASE_PROJECT_ID: "chat-backend-dev",
      GOOGLE_APPLICATION_CREDENTIALS: "C:\\secure\\firebase-admin.json"
    });

    expect(parsed.GOOGLE_APPLICATION_CREDENTIALS).toBe("C:\\secure\\firebase-admin.json");
    expect(parsed.FIREBASE_PROJECT_ID).toBe("chat-backend-dev");
  });

  it("requires the emulator in the test environment", () => {
    expect(() =>
      parseEnvironment({
        DATABASE_URL: databaseUrl,
        NODE_ENV: "test",
        FIREBASE_PROJECT_ID: "chat-backend-test"
      })
    ).toThrow("FIRESTORE_EMULATOR_HOST");
  });

  it("rejects emulator use in production", () => {
    expect(() =>
      parseEnvironment({
        DATABASE_URL: databaseUrl,
        NODE_ENV: "production",
        FIREBASE_PROJECT_ID: "chat-backend-test",
        FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080"
      })
    ).toThrow("cannot be configured in production");
  });

  it("parses the explicit development-project connectivity flag", () => {
    const parsed = parseEnvironment({
      DATABASE_URL: databaseUrl,
      NODE_ENV: "development",
      FIREBASE_PROJECT_ID: "chat-backend-machine-test",
      FIRESTORE_ALLOW_CLOUD_CONNECTIVITY_CHECK: "true"
    });

    expect(parsed.FIRESTORE_ALLOW_CLOUD_CONNECTIVITY_CHECK).toBe(true);
  });

  it("initializes one Firebase Admin app and returns one Firestore client", async () => {
    const firstApp = initializeFirebaseAdmin();
    const secondApp = initializeFirebaseAdmin();

    expect(secondApp).toBe(firstApp);
    expect(getApps().filter((app) => app.name === "chat-backend")).toHaveLength(1);
    expect(getFirestoreClient()).toBe(getFirestoreClient());

    await closeFirebaseAdmin();
  });
});
