import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error";
import {
  markMessageReadBodySchema,
  markMessageReadParamsSchema
} from "../validators/mark-message-read.validator";

export const validateMarkMessageReadRequest: RequestHandler = (request, _response, next): void => {
  const parsedParams = markMessageReadParamsSchema.safeParse(request.params);
  if (!parsedParams.success) {
    next(new AppError("Invalid chatId or messageId.", 400));
    return;
  }

  const parsedBody = markMessageReadBodySchema.safeParse(request.body);
  if (!parsedBody.success) {
    next(new AppError("Invalid userId.", 400));
    return;
  }

  request.params = parsedParams.data;
  request.body = parsedBody.data;
  next();
};
