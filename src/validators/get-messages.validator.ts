import { z } from "zod";

const messageLimitSchema = z
  .string()
  .regex(/^\d+$/, { error: "limit must be a base-10 integer." })
  .transform((value) => Number(value))
  .pipe(z.number().int().min(1).max(100));

export const getMessagesParamsSchema = z.strictObject({
  chatId: z.uuid().transform((value) => value.toLowerCase())
});

export const getMessagesQuerySchema = z.strictObject({
  limit: messageLimitSchema.optional().transform((value) => value ?? 50)
});

export type GetMessagesQuery = z.infer<typeof getMessagesQuerySchema>;
