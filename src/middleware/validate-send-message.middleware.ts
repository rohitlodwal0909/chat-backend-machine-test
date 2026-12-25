import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error";
import {
  sendMessageBodySchema,
  sendMessageParamsSchema
} from "../validators/send-message.validator";

export const validateSendMessageRequest: RequestHandler = (request, _response, next): void => {
  const parsedParams = sendMessageParamsSchema.safeParse(request.params);
  if (!parsedParams.success) {
    next(new AppError("Invalid chatId.", 400));
    return;
  }

  const parsedBody = sendMessageBodySchema.safeParse(request.body);
  if (!parsedBody.success) {
    next(new AppError("Invalid senderId or message text.", 400));
    return;
  }

  request.params = parsedParams.data;
  request.body = parsedBody.data;
  next();
};
