import { z } from "zod";

const normalizedUuidSchema = z.uuid().transform((value) => value.toLowerCase());

const messageTextSchema = z
  .string()
  .refine((text) => text.trim().length > 0, {
    error: "Message text must not be empty or whitespace-only."
  })
  .refine((text) => Array.from(text).length <= 5000, {
    error: "Message text must not exceed 5000 characters."
  });

export const sendMessageParamsSchema = z.strictObject({
  chatId: normalizedUuidSchema
});

export const sendMessageBodySchema = z.strictObject({
  senderId: normalizedUuidSchema,
  text: messageTextSchema
});

export type SendMessageBody = z.infer<typeof sendMessageBodySchema>;
export type SendMessageParams = z.infer<typeof sendMessageParamsSchema>;
