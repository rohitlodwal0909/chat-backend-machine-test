import { AppError } from "../errors/app-error";
import type { MessageChatAccessRepositoryPort } from "../repositories/chat.repository";
import type { FirestoreMessageRepositoryPort } from "../repositories/firestore.repository";
import { serializeFirestoreTimestamp } from "../utils/firestore-timestamp";

export interface UpdateLastSeenInput {
  chatId: string;
  userId: string;
  messageId: string;
}

export interface LastSeenResult {
  chatId: string;
  userId: string;
  messageId: string;
  messageCreatedAt: string;
  updatedAt: string;
}

export class UpdateLastSeenService {
  public constructor(
    private readonly chatAccessRepository: MessageChatAccessRepositoryPort,
    private readonly firestoreRepository: FirestoreMessageRepositoryPort
  ) {}

  public async update(input: UpdateLastSeenInput): Promise<LastSeenResult> {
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

    await this.firestoreRepository.setLastSeen(chatId, userId, input.messageId, message.createdAt);
    const lastSeen = await this.firestoreRepository.getLastSeen(chatId, userId);
    if (!lastSeen) {
      throw new AppError("The last-seen record could not be read.", 500);
    }

    const messageCreatedAt = serializeFirestoreTimestamp(lastSeen.messageCreatedAt);
    const updatedAt = serializeFirestoreTimestamp(lastSeen.updatedAt);
    if (!messageCreatedAt || !updatedAt) {
      throw new AppError("The last-seen timestamps are invalid.", 500);
    }

    return {
      chatId,
      userId,
      messageId: lastSeen.messageId,
      messageCreatedAt,
      updatedAt
    };
  }
}
