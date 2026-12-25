import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error";
import {
  getMessagesParamsSchema,
  getMessagesQuerySchema,
  type GetMessagesQuery
} from "../validators/get-messages.validator";

export interface GetMessagesLocals extends Record<string, unknown> {
  getMessagesQuery: GetMessagesQuery;
}

export const validateGetMessagesRequest: RequestHandler<
  { chatId: string },
  unknown,
  unknown,
  Record<string, unknown>,
  GetMessagesLocals
> = (request, response, next): void => {
  const parsedParams = getMessagesParamsSchema.safeParse(request.params);
  if (!parsedParams.success) {
    next(new AppError("Invalid chatId.", 400));
    return;
  }

  const parsedQuery = getMessagesQuerySchema.safeParse(request.query);
  if (!parsedQuery.success) {
    next(new AppError("Invalid limit.", 400));
    return;
  }

  request.params = parsedParams.data;
  response.locals.getMessagesQuery = parsedQuery.data;
  next();
};
