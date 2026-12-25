import type { ErrorRequestHandler } from "express";
import { logger } from "../config/logger";
import { AppError } from "../errors/app-error";
import { getFirebaseFailure } from "../errors/firebase-error";
import { sendFailure } from "../utils/api-response";

function getHttpStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return undefined;
  }

  return typeof error.status === "number" ? error.status : undefined;
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  request,
  response,
  _next
): void => {
  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      logger.error("Request failed", {
        method: request.method,
        path: request.path,
        statusCode: error.statusCode
      });
    }

    sendFailure(response, error.message, error.statusCode);
    return;
  }

  const firebaseFailure = getFirebaseFailure(error);
  if (firebaseFailure) {
    logger.error("Firebase request failed", {
      method: request.method,
      path: request.path,
      statusCode: firebaseFailure.statusCode,
      ...(firebaseFailure.code !== undefined ? { firebaseCode: firebaseFailure.code } : {})
    });
    sendFailure(
      response,
      firebaseFailure.statusCode === 503
        ? "Firebase service temporarily unavailable"
        : "Internal server error",
      firebaseFailure.statusCode
    );
    return;
  }

  const parserStatus = getHttpStatus(error);
  if (parserStatus === 400 || parserStatus === 413) {
    const message = parserStatus === 413 ? "Request body is too large" : "Invalid request body";
    sendFailure(response, message, parserStatus);
    return;
  }

  logger.error("Request failed", {
    method: request.method,
    path: request.path,
    statusCode: 500
  });
  sendFailure(response, "Internal server error", 500);
};
