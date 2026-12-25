import { Router } from "express";
import {
  createGetMessagesController,
  createMarkMessageReadController,
  createSendMessageController,
  createUpdateLastSeenController
} from "../controllers/message.controller";
import { validateGetMessagesRequest } from "../middleware/validate-get-messages.middleware";
import { validateMarkMessageReadRequest } from "../middleware/validate-mark-message-read.middleware";
import { validateSendMessageRequest } from "../middleware/validate-send-message.middleware";
import { validateUpdateLastSeenRequest } from "../middleware/validate-update-last-seen.middleware";
import type { GetMessagesService } from "../services/get-messages.service";
import type { MarkMessageReadService } from "../services/mark-message-read.service";
import type { SendMessageService } from "../services/send-message.service";
import type { UpdateLastSeenService } from "../services/update-last-seen.service";

export function createMessageRoutes(
  sendMessageService: SendMessageService,
  getMessagesService: GetMessagesService,
  markMessageReadService: MarkMessageReadService,
  updateLastSeenService: UpdateLastSeenService
): Router {
  const routes = Router();
  routes.get(
    "/chat/:chatId/messages",
    validateGetMessagesRequest,
    createGetMessagesController(getMessagesService)
  );
  routes.post(
    "/chat/:chatId/message/send",
    validateSendMessageRequest,
    createSendMessageController(sendMessageService)
  );
  routes.post(
    "/chat/:chatId/message/:messageId/read",
    validateMarkMessageReadRequest,
    createMarkMessageReadController(markMessageReadService)
  );
  routes.post(
    "/chat/:chatId/lastseen",
    validateUpdateLastSeenRequest,
    createUpdateLastSeenController(updateLastSeenService)
  );

  return routes;
}
