import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error";
import { listUserChatsParamsSchema } from "../validators/list-user-chats.validator";

export const validateListUserChatsRequest: RequestHandler = (request, _response, next): void => {
  const parsedParams = listUserChatsParamsSchema.safeParse(request.params);
  if (!parsedParams.success) {
    next(new AppError("Invalid userId.", 400));
    return;
  }

  request.params = parsedParams.data;
  next();
};
