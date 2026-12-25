import { z } from "zod";

export const listUserChatsParamsSchema = z.strictObject({
  userId: z.uuid().transform((value) => value.toLowerCase())
});

export type ListUserChatsParams = z.infer<typeof listUserChatsParamsSchema>;
