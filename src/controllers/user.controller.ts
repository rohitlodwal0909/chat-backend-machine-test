import type { RequestHandler } from "express";
import type { ListUserChatsService } from "../services/list-user-chats.service";
import { sendSuccess } from "../utils/api-response";

export function createListUserChatsController(
  service: ListUserChatsService
): RequestHandler<{ userId: string }> {
  return async (request, response, next): Promise<void> => {
    try {
      const result = await service.list(request.params.userId);
      sendSuccess(response, result, "User chats retrieved");
    } catch (error: unknown) {
      next(error);
    }
  };
}
