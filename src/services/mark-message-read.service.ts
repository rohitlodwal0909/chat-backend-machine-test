import { AppError } from "../errors/app-error";
import type { MessageChatAccessRepositoryPort } from "../repositories/chat.repository";
import type { FirestoreMessageRepositoryPort } from "../repositories/firestore.repository";
import { serializeFirestoreTimestamp } from "../utils/firestore-timestamp";

export interface MarkMessageReadInput {
  chatId: string;
  messageId: string;
  userId: string;
}

export interface MarkedMessageRead {
  chatId: string;
  messageId: string;
  userId: string;
  readAt: string;
}

export class MarkMessageReadService {
  public constructor(
    private readonly chatAccessRepository: MessageChatAccessRepositoryPort,
    private readonly firestoreRepository: FirestoreMessageRepositoryPort
  ) {}

  public async markRead(input: MarkMessageReadInput): Promise<MarkedMessageRead> {
    const chatId = input.chatId.toLowerCase();
    const userId = input.userId.toLowerCase();

    const chat = await this.chatAccessRepository.findChatById(chatId);
    if (!chat) {
      throw new AppError("Chat not found.", 404);
    }

    const user = await this.chatAccessRepository.findUserById(userId);
    if (!user) {
      throw new AppError("User not found.", 404);
    }

    const isMember = await this.chatAccessRepository.isChatMember(chatId, userId);
    if (!isMember) {
      throw new AppError("User is not a member of this chat.", 403);
    }

    const message = await this.firestoreRepository.getMessage(chatId, input.messageId);
    if (!message) {
      throw new AppError("Message not found.", 404);
    }

    let receipt = await this.firestoreRepository.getReadReceipt(chatId, input.messageId, userId);
    if (!receipt) {
      await this.firestoreRepository.setReadReceipt(chatId, input.messageId, userId);
      receipt = await this.firestoreRepository.getReadReceipt(chatId, input.messageId, userId);
    }
    if (!receipt) {
      throw new AppError("The read receipt could not be read.", 500);
    }

    const readAt = serializeFirestoreTimestamp(receipt.readAt);
    if (!readAt) {
      throw new AppError("The read receipt timestamp is invalid.", 500);
    }

    return { chatId, messageId: input.messageId, userId, readAt };
  }
}
