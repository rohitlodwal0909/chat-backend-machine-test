import { z } from "zod";

const normalizedUuidSchema = z.uuid().transform((userId) => userId.toLowerCase());

export const createDirectChatBodySchema = z
  .strictObject({
    userAId: normalizedUuidSchema,
    userBId: normalizedUuidSchema
  })
  .refine((body) => body.userAId !== body.userBId, {
    error: "A direct chat requires two different user IDs.",
    path: ["userBId"]
  });

export type CreateDirectChatBody = z.infer<typeof createDirectChatBodySchema>;
