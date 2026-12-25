import "dotenv/config";
import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    LOG_LEVEL: z
      .enum(["error", "warn", "info", "http", "verbose", "debug", "silly"])
      .default("info"),
    CORS_ORIGIN: z.string().default("*"),
    JSON_BODY_LIMIT: z.enum(["100kb", "1mb", "5mb"]).default("1mb"),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(10_000),
    FIREBASE_PROJECT_ID: z.string().trim().min(1).optional(),
    FIRESTORE_EMULATOR_HOST: z.string().trim().min(1).optional(),
    FIRESTORE_ALLOW_CLOUD_CONNECTIVITY_CHECK: z.stringbool().default(false),
    GOOGLE_APPLICATION_CREDENTIALS: z.string().trim().min(1).optional(),
    DATABASE_URL: z
      .url()
      .refine((value) => value.startsWith("mysql://"), "DATABASE_URL must use the mysql protocol")
  })
  .superRefine((data, context) => {
    if (data.NODE_ENV === "test" && !data.FIRESTORE_EMULATOR_HOST) {
      context.addIssue({
        code: "custom",
        path: ["FIRESTORE_EMULATOR_HOST"],
        message: "Firestore tests must use the emulator"
      });
    }

    if (data.FIRESTORE_EMULATOR_HOST && !data.FIREBASE_PROJECT_ID) {
      context.addIssue({
        code: "custom",
        path: ["FIREBASE_PROJECT_ID"],
        message: "FIREBASE_PROJECT_ID is required when the Firestore emulator is configured"
      });
    }

    if (data.NODE_ENV === "production" && data.FIRESTORE_EMULATOR_HOST) {
      context.addIssue({
        code: "custom",
        path: ["FIRESTORE_EMULATOR_HOST"],
        message: "The Firestore emulator cannot be configured in production"
      });
    }
  });

export function parseEnvironment(source: NodeJS.ProcessEnv): z.infer<typeof envSchema> {
  const parsedEnv = envSchema.safeParse(source);

  if (!parsedEnv.success) {
    const details = parsedEnv.error.issues
      .map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`)
      .join("; ");

    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return parsedEnv.data;
}

const parsedEnv = parseEnvironment(process.env);

export const env = {
  nodeEnv: parsedEnv.NODE_ENV,
  port: parsedEnv.PORT,
  logLevel: parsedEnv.LOG_LEVEL,
  corsOrigin: parsedEnv.CORS_ORIGIN,
  jsonBodyLimit: parsedEnv.JSON_BODY_LIMIT,
  shutdownTimeoutMs: parsedEnv.SHUTDOWN_TIMEOUT_MS,
  databaseUrl: parsedEnv.DATABASE_URL,
  firebaseProjectId: parsedEnv.FIREBASE_PROJECT_ID,
  firestoreEmulatorHost: parsedEnv.FIRESTORE_EMULATOR_HOST,
  firestoreAllowCloudConnectivityCheck: parsedEnv.FIRESTORE_ALLOW_CLOUD_CONNECTIVITY_CHECK,
  googleApplicationCredentials: parsedEnv.GOOGLE_APPLICATION_CREDENTIALS
};
