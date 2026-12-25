import { Buffer } from "node:buffer";
import { z } from "zod";

export const firestoreMessageIdSchema = z
  .string()
  .refine(
    (value) =>
      value.length > 0 &&
      Buffer.byteLength(value, "utf8") <= 1500 &&
      !value.includes("/") &&
      value !== "." &&
      value !== ".." &&
      !/^__.*__$/.test(value),
    { error: "messageId must be a valid Firestore document ID." }
  );

const normalizedUuidSchema = z.uuid().transform((value) => value.toLowerCase());

export const markMessageReadParamsSchema = z.strictObject({
  chatId: normalizedUuidSchema,
  messageId: firestoreMessageIdSchema
});

export const markMessageReadBodySchema = z.strictObject({
  userId: normalizedUuidSchema
});

export type MarkMessageReadBody = z.infer<typeof markMessageReadBodySchema>;
export type MarkMessageReadParams = z.infer<typeof markMessageReadParamsSchema>;
