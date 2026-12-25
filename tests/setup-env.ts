import "dotenv/config";

process.env["NODE_ENV"] = "test";
process.env["DATABASE_URL"] ??= "mysql://test:test@127.0.0.1:3307/test";
process.env["FIREBASE_PROJECT_ID"] = "chat-backend-test";
process.env["FIRESTORE_EMULATOR_HOST"] = "127.0.0.1:8080";
