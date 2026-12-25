import type { RequestHandler } from "express";
import type { GetMessagesLocals } from "../middleware/validate-get-messages.middleware";
import type { GetMessagesService } from "../services/get-messages.service";
import type { MarkMessageReadService } from "../services/mark-message-read.service";
import type { SendMessageService } from "../services/send-message.service";
import type { UpdateLastSeenService } from "../services/update-last-seen.service";
import type { MarkMessageReadBody } from "../validators/mark-message-read.validator";
import type { UpdateLastSeenBody } from "../validators/update-last-seen.validator";
import type { SendMessageBody } from "../validators/send-message.validator";
import { sendSuccess } from "../utils/api-response";

export function createSendMessageController(
  service: SendMessageService
): RequestHandler<{ chatId: string }, unknown, SendMessageBody> {
  return async (request, response, next): Promise<void> => {
    try {
      const result = await service.send({
        chatId: request.params.chatId,
        senderId: request.body.senderId,
        text: request.body.text
      });

      sendSuccess(response, result, "Message sent", 201);
    } catch (error: unknown) {
      next(error);
    }
  };
}

export function createGetMessagesController(
  service: GetMessagesService
): RequestHandler<
  { chatId: string },
  unknown,
  unknown,
  Record<string, unknown>,
  GetMessagesLocals
> {
  return async (request, response, next): Promise<void> => {
    try {
      const messages = await service.list(
        request.params.chatId,
        response.locals.getMessagesQuery.limit
      );

      sendSuccess(response, { messages }, "Messages retrieved");
    } catch (error: unknown) {
      next(error);
    }
  };
}

export function createMarkMessageReadController(
  service: MarkMessageReadService
): RequestHandler<{ chatId: string; messageId: string }, unknown, MarkMessageReadBody> {
  return async (request, response, next): Promise<void> => {
    try {
      const result = await service.markRead({
        chatId: request.params.chatId,
        messageId: request.params.messageId,
        userId: request.body.userId
      });

      sendSuccess(response, result, "Message marked as read");
    } catch (error: unknown) {
      next(error);
    }
  };
}

export function createUpdateLastSeenController(
  service: UpdateLastSeenService
): RequestHandler<{ chatId: string }, unknown, UpdateLastSeenBody> {
  return async (request, response, next): Promise<void> => {
    try {
      const result = await service.update({
        chatId: request.params.chatId,
        userId: request.body.userId,
        messageId: request.body.messageId
      });

      sendSuccess(response, result, "Last seen updated");
    } catch (error: unknown) {
      next(error);
    }
  };
}
