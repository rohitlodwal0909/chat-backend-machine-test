import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error";
import { createDirectChatBodySchema } from "../validators/create-direct-chat.validator";

export const validateCreateDirectChatBody: RequestHandler = (request, _response, next): void => {
  const parsedBody = createDirectChatBodySchema.safeParse(request.body);
  if (!parsedBody.success) {
    next(new AppError("Invalid request body", 400));
    return;
  }

  request.body = parsedBody.data;
  next();
};
