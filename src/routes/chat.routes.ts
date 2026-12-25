import { Router } from "express";
import { createDirectChatController } from "../controllers/chat.controller";
import { validateCreateDirectChatBody } from "../middleware/validate-create-direct-chat.middleware";

export const chatRoutes = Router();

chatRoutes.post("/chat/create", validateCreateDirectChatBody, createDirectChatController);
