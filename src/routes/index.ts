import { Router } from "express";
import { FirestoreRepository } from "../repositories/firestore.repository";
import { PrismaChatRepository } from "../repositories/chat.repository";
import { GetMessagesService } from "../services/get-messages.service";
import { MarkMessageReadService } from "../services/mark-message-read.service";
import { UpdateLastSeenService } from "../services/update-last-seen.service";
import { SendMessageService } from "../services/send-message.service";
import { ListUserChatsService } from "../services/list-user-chats.service";
import { chatRoutes } from "./chat.routes";
import { docsRoutes } from "./docs.routes";
import { createMessageRoutes } from "./message.routes";
import { healthRoutes } from "./health.routes";
import { createUserRoutes } from "./user.routes";

export function createRoutes(
  sendMessageService?: SendMessageService,
  getMessagesService?: GetMessagesService,
  markMessageReadService?: MarkMessageReadService,
  updateLastSeenService?: UpdateLastSeenService,
  listUserChatsService?: ListUserChatsService
): Router {
  const routes = Router();
  const chatRepository = new PrismaChatRepository();
  const firestoreRepository = new FirestoreRepository();
  const messageService =
    sendMessageService ?? new SendMessageService(chatRepository, firestoreRepository);
  const messagesService =
    getMessagesService ?? new GetMessagesService(chatRepository, firestoreRepository);
  const messageReadService =
    markMessageReadService ?? new MarkMessageReadService(chatRepository, firestoreRepository);
  const lastSeenService =
    updateLastSeenService ?? new UpdateLastSeenService(chatRepository, firestoreRepository);
  const userChatsService = listUserChatsService ?? new ListUserChatsService(chatRepository);

  routes.use(healthRoutes);
  routes.use(chatRoutes);
  routes.use(
    createMessageRoutes(messageService, messagesService, messageReadService, lastSeenService)
  );
  routes.use(createUserRoutes(userChatsService));
  routes.use(docsRoutes);

  return routes;
}

export const routes = createRoutes();
