import { Timestamp } from "firebase-admin/firestore";
import { serializeFirestoreTimestamp } from "../src/utils/firestore-timestamp";

describe("serializeFirestoreTimestamp", () => {
  it("preserves all nine fractional timestamp digits", () => {
    expect(serializeFirestoreTimestamp(new Timestamp(1, 123_456_789))).toBe(
      "1970-01-01T00:00:01.123456789Z"
    );
  });

  it("serializes zero nanoseconds safely", () => {
    expect(serializeFirestoreTimestamp(new Timestamp(1, 0))).toBe("1970-01-01T00:00:01.000000000Z");
  });

  it("returns null for absent timestamps", () => {
    expect(serializeFirestoreTimestamp(null)).toBeNull();
    expect(serializeFirestoreTimestamp(undefined)).toBeNull();
  });
});
