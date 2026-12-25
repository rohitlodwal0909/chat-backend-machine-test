import type { Timestamp } from "firebase-admin/firestore";

export function serializeFirestoreTimestamp(
  timestamp: Timestamp | null | undefined
): string | null {
  if (!timestamp) {
    return null;
  }

  const { seconds, nanoseconds } = timestamp;
  if (
    !Number.isSafeInteger(seconds) ||
    !Number.isInteger(nanoseconds) ||
    nanoseconds < 0 ||
    nanoseconds > 999_999_999
  ) {
    return null;
  }

  try {
    const secondPrecisionDate = new Date(seconds * 1000);
    if (Number.isNaN(secondPrecisionDate.getTime())) {
      return null;
    }

    const datePrefix = secondPrecisionDate.toISOString().slice(0, 19);
    const fraction = nanoseconds.toString().padStart(9, "0");
    return `${datePrefix}.${fraction}Z`;
  } catch {
    return null;
  }
}
