import { z } from "zod";
import { firestoreMessageIdSchema } from "./mark-message-read.validator";

const normalizedUuidSchema = z.uuid().transform((value) => value.toLowerCase());

export const updateLastSeenParamsSchema = z.strictObject({
  chatId: normalizedUuidSchema
});

export const updateLastSeenBodySchema = z.strictObject({
  userId: normalizedUuidSchema,
  messageId: firestoreMessageIdSchema
});

export type UpdateLastSeenBody = z.infer<typeof updateLastSeenBodySchema>;
