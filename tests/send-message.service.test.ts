import { Timestamp } from "firebase-admin/firestore";
import { AppError } from "../src/errors/app-error";
import type { MessageChatAccessRepositoryPort } from "../src/repositories/chat.repository";
import type { FirestoreMessageRepositoryPort } from "../src/repositories/firestore.repository";
import type {
  LastSeenDocument,
  MessageDocument,
  NewMessage,
  ReadReceiptDocument
} from "../src/models/firestore";
import { SendMessageService } from "../src/services/send-message.service";

const chatId = "00000000-0000-4000-8000-000000000010";
const senderId = "00000000-0000-4000-8000-000000000001";
const messageTimestamp = new Timestamp(1_700_000_000, 123_456_789);

class StubChatAccessRepository implements MessageChatAccessRepositoryPort {
  public chatExists = true;
  public senderExists = true;
  public isMember = true;
  public readonly calls: string[] = [];

  public findChatById(requestedChatId: string): Promise<{ id: string } | null> {
    this.calls.push(`chat:${requestedChatId}`);
    return Promise.resolve(this.chatExists ? { id: requestedChatId } : null);
  }

  public findUserById(requestedUserId: string): Promise<{ id: string } | null> {
    this.calls.push(`user:${requestedUserId}`);
    return Promise.resolve(this.senderExists ? { id: requestedUserId } : null);
  }

  public isChatMember(requestedChatId: string, requestedUserId: string): Promise<boolean> {
    this.calls.push(`member:${requestedChatId}:${requestedUserId}`);
    return Promise.resolve(this.isMember);
  }
}

class StubFirestoreMessageRepository implements FirestoreMessageRepositoryPort {
  public readonly writes: NewMessage[] = [];
  public readonly documents = new Map<string, MessageDocument>();
  public createError: Error | undefined;
  public readError: Error | undefined;
  private messageCounter = 0;

  public createMessage(message: NewMessage): Promise<string> {
    this.writes.push(message);
    if (this.createError) {
      return Promise.reject(this.createError);
    }

    this.messageCounter += 1;
    const messageId = `00000000-0000-4000-8000-${String(this.messageCounter).padStart(12, "0")}`;
    this.documents.set(`${message.chatId}/${messageId}`, {
      senderId: message.senderId,
      text: message.text,
      createdAt: messageTimestamp
    });
    return Promise.resolve(messageId);
  }

  public getMessage(requestedChatId: string, messageId: string): Promise<MessageDocument | null> {
    if (this.readError) {
      return Promise.reject(this.readError);
    }

    return Promise.resolve(this.documents.get(`${requestedChatId}/${messageId}`) ?? null);
  }

  public listMessages(requestedChatId: string): Promise<Array<MessageDocument & { id: string }>> {
    const prefix = `${requestedChatId}/`;
    const messages = Array.from(this.documents.entries())
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, message]) => ({ id: key.slice(prefix.length), ...message }));
    return Promise.resolve(messages);
  }

  public setReadReceipt(): Promise<void> {
    return Promise.resolve();
  }

  public getReadReceipt(): Promise<ReadReceiptDocument | null> {
    return Promise.resolve(null);
  }

  public setLastSeen(): Promise<void> {
    return Promise.resolve();
  }

  public getLastSeen(): Promise<LastSeenDocument | null> {
    return Promise.resolve(null);
  }
}

describe("SendMessageService", () => {
  it("authorizes membership, writes once, reads the committed timestamp, and serializes it", async () => {
    const chatRepository = new StubChatAccessRepository();
    const firestoreRepository = new StubFirestoreMessageRepository();
    const service = new SendMessageService(chatRepository, firestoreRepository);
    const text = "Hello Bob!";

    const result = await service.send({ chatId: chatId.toUpperCase(), senderId, text });

    expect(result).toEqual({
      messageId: "00000000-0000-4000-8000-000000000001",
      chatId,
      senderId,
      text,
      createdAt: "2023-11-14T22:13:20.123456789Z"
    });
    expect(chatRepository.calls).toEqual([
      `chat:${chatId}`,
      `user:${senderId}`,
      `member:${chatId}:${senderId}`
    ]);
    expect(firestoreRepository.writes).toEqual([{ chatId, senderId, text }]);
  });

  it("preserves Unicode and multiline text", async () => {
    const firestoreRepository = new StubFirestoreMessageRepository();
    const service = new SendMessageService(new StubChatAccessRepository(), firestoreRepository);
    const text = "مرحبا Bob! 👋\nनमस्ते\nSecond line";

    const result = await service.send({ chatId, senderId, text });

    expect(result.text).toBe(text);
    expect(firestoreRepository.writes[0]?.text).toBe(text);
  });

  it("returns 404 when the chat or sender is missing", async () => {
    const missingChatRepository = new StubChatAccessRepository();
    missingChatRepository.chatExists = false;
    const missingChatFirestore = new StubFirestoreMessageRepository();
    const missingChatService = new SendMessageService(missingChatRepository, missingChatFirestore);
    await expect(
      missingChatService.send({ chatId, senderId, text: "hello" })
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(missingChatFirestore.writes).toHaveLength(0);

    const missingSenderRepository = new StubChatAccessRepository();
    missingSenderRepository.senderExists = false;
    const missingSenderFirestore = new StubFirestoreMessageRepository();
    const missingSenderService = new SendMessageService(
      missingSenderRepository,
      missingSenderFirestore
    );
    await expect(
      missingSenderService.send({ chatId, senderId, text: "hello" })
    ).rejects.toBeInstanceOf(AppError);
    expect(missingSenderFirestore.writes).toHaveLength(0);
  });

  it("rejects non-members before any Firestore write", async () => {
    const accessRepository = new StubChatAccessRepository();
    accessRepository.isMember = false;
    const firestoreRepository = new StubFirestoreMessageRepository();
    const service = new SendMessageService(accessRepository, firestoreRepository);

    await expect(service.send({ chatId, senderId, text: "hello" })).rejects.toMatchObject({
      statusCode: 403
    });
    expect(firestoreRepository.writes).toHaveLength(0);
  });

  it("does not retry a failed non-idempotent create", async () => {
    const firestoreRepository = new StubFirestoreMessageRepository();
    firestoreRepository.createError = new Error("write failed");
    const service = new SendMessageService(new StubChatAccessRepository(), firestoreRepository);

    await expect(service.send({ chatId, senderId, text: "hello" })).rejects.toBe(
      firestoreRepository.createError
    );
    expect(firestoreRepository.writes).toHaveLength(1);
  });
});
