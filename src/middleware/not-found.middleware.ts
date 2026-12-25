import type { RequestHandler } from "express";
import { AppError } from "../errors/app-error";

export const notFoundMiddleware: RequestHandler = (_request, _response, next): void => {
  next(new AppError("Route not found", 404));
};
