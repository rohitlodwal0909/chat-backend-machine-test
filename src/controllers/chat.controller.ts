import type { RequestHandler } from "express";
import { PrismaChatRepository } from "../repositories/chat.repository";
import { DirectChatService } from "../services/direct-chat.service";
import type { CreateDirectChatBody } from "../validators/create-direct-chat.validator";
import { sendSuccess } from "../utils/api-response";

const directChatService = new DirectChatService(new PrismaChatRepository());

export const createDirectChatController: RequestHandler<
  Record<string, string>,
  unknown,
  CreateDirectChatBody
> = async (request, response, next): Promise<void> => {
  try {
    const result = await directChatService.createOrGet(request.body);
    sendSuccess(
      response,
      { chatId: result.chatId },
      result.created ? "Direct chat created" : "Direct chat already exists",
      result.created ? 201 : 200
    );
  } catch (error: unknown) {
    next(error);
  }
};
