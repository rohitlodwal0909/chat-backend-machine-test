import { AppError } from "../errors/app-error";
import type { FirestoreMessageRepositoryPort } from "../repositories/firestore.repository";
import type { MessageChatAccessRepositoryPort } from "../repositories/chat.repository";
import { serializeFirestoreTimestamp } from "../utils/firestore-timestamp";

export interface SendMessageInput {
  chatId: string;
  senderId: string;
  text: string;
}

export interface SentMessage {
  messageId: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAt: string;
}

export class SendMessageService {
  public constructor(
    private readonly chatAccessRepository: MessageChatAccessRepositoryPort,
    private readonly firestoreRepository: FirestoreMessageRepositoryPort
  ) {}

  public async send(input: SendMessageInput): Promise<SentMessage> {
    const chatId = input.chatId.toLowerCase();
    const senderId = input.senderId.toLowerCase();

    const chat = await this.chatAccessRepository.findChatById(chatId);
    if (!chat) {
      throw new AppError("Chat not found.", 404);
    }

    const sender = await this.chatAccessRepository.findUserById(senderId);
    if (!sender) {
      throw new AppError("Sender not found.", 404);
    }

    const isMember = await this.chatAccessRepository.isChatMember(chatId, senderId);
    if (!isMember) {
      throw new AppError("Sender is not a member of this chat.", 403);
    }

    const messageId = await this.firestoreRepository.createMessage({
      chatId,
      senderId,
      text: input.text
    });
    const storedMessage = await this.firestoreRepository.getMessage(chatId, messageId);
    if (!storedMessage) {
      throw new AppError("The stored message could not be read.", 500);
    }

    const createdAt = serializeFirestoreTimestamp(storedMessage.createdAt);
    if (!createdAt) {
      throw new AppError("The stored message timestamp is invalid.", 500);
    }

    return {
      messageId,
      chatId,
      senderId: storedMessage.senderId,
      text: storedMessage.text,
      createdAt
    };
  }
}
