import { FirebaseError } from "firebase-admin/app";

export interface FirebaseFailure {
  statusCode: 500 | 503;
  code?: number | string;
}

function errorCode(error: unknown): number | string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }

  const code = error.code;
  if (typeof code === "number") {
    return code;
  }

  return typeof code === "string" && /^[a-z0-9._/-]{1,80}$/i.test(code) ? code : undefined;
}

export function getFirebaseFailure(error: unknown): FirebaseFailure | undefined {
  const code = errorCode(error);
  const isFirebaseError = error instanceof FirebaseError;
  const isGoogleFirestoreError = error instanceof Error && error.name === "GoogleError";

  if (!isFirebaseError && !isGoogleFirestoreError) {
    return undefined;
  }

  const retryableCodes = new Set([4, 8, 10, 14]);
  const isRetryable =
    (typeof code === "number" && retryableCodes.has(code)) ||
    (typeof code === "string" &&
      /(?:unavailable|deadline-exceeded|resource-exhausted)/i.test(code));

  return {
    statusCode: isRetryable ? 503 : 500,
    ...(code !== undefined ? { code } : {})
  };
}
