import { AppError } from "../errors/app-error";
import type { MessageChatAccessRepositoryPort } from "../repositories/chat.repository";
import type { FirestoreMessageRepositoryPort } from "../repositories/firestore.repository";
import { serializeFirestoreTimestamp } from "../utils/firestore-timestamp";

export interface ListedMessage {
  messageId: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAt: string;
}

export class GetMessagesService {
  public constructor(
    private readonly chatAccessRepository: MessageChatAccessRepositoryPort,
    private readonly firestoreRepository: FirestoreMessageRepositoryPort
  ) {}

  public async list(chatIdInput: string, limit: number): Promise<ListedMessage[]> {
    const chatId = chatIdInput.toLowerCase();
    const chat = await this.chatAccessRepository.findChatById(chatId);
    if (!chat) {
      throw new AppError("Chat not found.", 404);
    }

    const messages = await this.firestoreRepository.listMessages(chatId, limit);
    return messages.map((message) => {
      const createdAt = serializeFirestoreTimestamp(message.createdAt);
      if (!createdAt) {
        throw new AppError("A stored message timestamp is invalid.", 500);
      }

      return {
        messageId: message.id,
        chatId,
        senderId: message.senderId,
        text: message.text,
        createdAt
      };
    });
  }
}
