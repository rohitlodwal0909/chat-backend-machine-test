import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error";
import {
  updateLastSeenBodySchema,
  updateLastSeenParamsSchema
} from "../validators/update-last-seen.validator";

export const validateUpdateLastSeenRequest: RequestHandler = (request, _response, next): void => {
  const parsedParams = updateLastSeenParamsSchema.safeParse(request.params);
  if (!parsedParams.success) {
    next(new AppError("Invalid chatId.", 400));
    return;
  }

  const parsedBody = updateLastSeenBodySchema.safeParse(request.body);
  if (!parsedBody.success) {
    next(new AppError("Invalid userId or messageId.", 400));
    return;
  }

  request.params = parsedParams.data;
  request.body = parsedBody.data;
  next();
};
