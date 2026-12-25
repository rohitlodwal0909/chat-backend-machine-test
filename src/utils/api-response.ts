import type { Response } from "express";

interface ApiSuccess<TData> {
  success: true;
  message: string;
  data: TData;
}

interface ApiFailure {
  success: false;
  message: string;
  data: null;
}

export function sendSuccess(
  response: Response,
  data: unknown,
  message = "Request successful",
  statusCode = 200
): void {
  const body: ApiSuccess<unknown> = { success: true, message, data };
  response.status(statusCode).json(body);
}

export function sendFailure(response: Response, message: string, statusCode: number): void {
  const body: ApiFailure = { success: false, message, data: null };
  response.status(statusCode).json(body);
}
