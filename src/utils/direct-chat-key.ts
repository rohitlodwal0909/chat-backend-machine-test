import { z } from "zod";

const userIdSchema = z.uuid();

function normalizeUserId(userId: string): string {
  return userIdSchema.parse(userId).toLowerCase();
}

export function generateDirectKey(firstUserId: string, secondUserId: string): string {
  const first = normalizeUserId(firstUserId);
  const second = normalizeUserId(secondUserId);

  if (first === second) {
    throw new Error("A direct chat requires two different user IDs.");
  }

  return first < second ? `${first}:${second}` : `${second}:${first}`;
}
