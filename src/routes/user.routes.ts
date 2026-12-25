import { Router } from "express";
import { createListUserChatsController } from "../controllers/user.controller";
import { validateListUserChatsRequest } from "../middleware/validate-list-user-chats.middleware";
import type { ListUserChatsService } from "../services/list-user-chats.service";

export function createUserRoutes(service: ListUserChatsService): Router {
  const routes = Router();
  routes.get(
    "/user/:userId/chats",
    validateListUserChatsRequest,
    createListUserChatsController(service)
  );
  return routes;
}
