import { AppError } from "../errors/app-error";
import type { UserChatsRepositoryPort } from "../repositories/chat.repository";

export class ListUserChatsService {
  public constructor(private readonly repository: UserChatsRepositoryPort) {}

  public async list(
    userIdInput: string
  ): Promise<{ chats: Array<{ chatId: string; memberIds: string[] }> }> {
    const chats = await this.repository.findUserChats(userIdInput.toLowerCase());
    if (chats === null) {
      throw new AppError("User not found.", 404);
    }

    const chatsById = new Map<string, Set<string>>();
    for (const chat of chats) {
      const memberIds = chatsById.get(chat.chatId) ?? new Set<string>();
      for (const memberId of chat.memberIds) {
        memberIds.add(memberId);
      }
      chatsById.set(chat.chatId, memberIds);
    }

    return {
      chats: Array.from(chatsById, ([chatId, memberIds]) => ({
        chatId,
        memberIds: Array.from(memberIds).sort()
      }))
    };
  }
}
