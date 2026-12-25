import type { RequestHandler } from "express";
import { sendSuccess } from "../utils/api-response";

export const healthController: RequestHandler = (_request, response): void => {
  sendSuccess(
    response,
    { status: "ok", timestamp: new Date().toISOString() },
    "Service is healthy"
  );
};
