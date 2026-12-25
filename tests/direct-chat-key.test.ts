import { generateDirectKey } from "../src/utils/direct-chat-key";

const firstUserId = "00000000-0000-4000-8000-000000000001";
const secondUserId = "00000000-0000-4000-8000-000000000002";

describe("generateDirectKey", () => {
  it("returns UUIDs in canonical sorted order", () => {
    expect(generateDirectKey(firstUserId, secondUserId)).toBe(`${firstUserId}:${secondUserId}`);
  });

  it("returns the same key when user IDs are reversed", () => {
    expect(generateDirectKey(firstUserId, secondUserId)).toBe(
      generateDirectKey(secondUserId, firstUserId)
    );
  });

  it("normalizes UUIDs to lowercase", () => {
    expect(generateDirectKey(firstUserId.toUpperCase(), secondUserId)).toBe(
      `${firstUserId}:${secondUserId}`
    );
  });

  it("rejects identical user IDs", () => {
    expect(() => generateDirectKey(firstUserId, firstUserId)).toThrow(
      "A direct chat requires two different user IDs."
    );
  });
});
