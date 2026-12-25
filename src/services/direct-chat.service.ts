import { AppError } from "../errors/app-error";
import {
  isDirectKeyUniqueConflict,
  type DirectChatRepositoryPort
} from "../repositories/chat.repository";
import { generateDirectKey } from "../utils/direct-chat-key";
import type { CreateDirectChatBody } from "../validators/create-direct-chat.validator";

export interface CreateOrGetDirectChatResult {
  chatId: string;
  created: boolean;
}

export class DirectChatService {
  public constructor(private readonly repository: DirectChatRepositoryPort) {}

  public async createOrGet(input: CreateDirectChatBody): Promise<CreateOrGetDirectChatResult> {
    const normalizedUserAId = input.userAId.toLowerCase();
    const normalizedUserBId = input.userBId.toLowerCase();

    if (normalizedUserAId === normalizedUserBId) {
      throw new AppError("A direct chat requires two different user IDs.", 400);
    }

    const firstUserId =
      normalizedUserAId < normalizedUserBId ? normalizedUserAId : normalizedUserBId;
    const secondUserId =
      normalizedUserAId < normalizedUserBId ? normalizedUserBId : normalizedUserAId;
    const userIds: [string, string] = [firstUserId, secondUserId];
    const directKey = generateDirectKey(normalizedUserAId, normalizedUserBId);

    const existingUserIds = new Set(await this.repository.findExistingUserIds(userIds));
    if (userIds.some((userId) => !existingUserIds.has(userId))) {
      throw new AppError("One or both users do not exist.", 404);
    }

    const existingChat = await this.repository.findDirectChatByKey(directKey);
    if (existingChat) {
      return { chatId: existingChat.id, created: false };
    }

    try {
      const chat = await this.repository.createDirectChat(directKey, userIds);
      return { chatId: chat.id, created: true };
    } catch (error: unknown) {
      if (!isDirectKeyUniqueConflict(error)) {
        throw error;
      }

      const concurrentChat = await this.repository.findDirectChatByKey(directKey);
      if (!concurrentChat) {
        throw error;
      }

      return { chatId: concurrentChat.id, created: false };
    }
  }
}
