import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { errorHandler } from "./middleware/error-handler.middleware";
import { notFoundMiddleware } from "./middleware/not-found.middleware";
import { createRoutes, routes } from "./routes";
import type { SendMessageService } from "./services/send-message.service";
import type { GetMessagesService } from "./services/get-messages.service";
import type { MarkMessageReadService } from "./services/mark-message-read.service";
import type { UpdateLastSeenService } from "./services/update-last-seen.service";
import type { ListUserChatsService } from "./services/list-user-chats.service";

export interface AppOptions {
  sendMessageService?: SendMessageService;
  getMessagesService?: GetMessagesService;
  markMessageReadService?: MarkMessageReadService;
  updateLastSeenService?: UpdateLastSeenService;
  listUserChatsService?: ListUserChatsService;
}

export function createApp(options: AppOptions = {}): express.Express {
  const app = express();
  const corsOrigins =
    env.corsOrigin === "*" ? "*" : env.corsOrigin.split(",").map((origin) => origin.trim());

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: env.jsonBodyLimit }));
  app.use(
    options.sendMessageService ||
      options.getMessagesService ||
      options.markMessageReadService ||
      options.updateLastSeenService ||
      options.listUserChatsService
      ? createRoutes(
          options.sendMessageService,
          options.getMessagesService,
          options.markMessageReadService,
          options.updateLastSeenService,
          options.listUserChatsService
        )
      : routes
  );
  app.use(notFoundMiddleware);
  app.use(errorHandler);

  return app;
}
