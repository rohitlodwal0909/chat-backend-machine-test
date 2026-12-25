import { Timestamp } from "firebase-admin/firestore";
import request from "supertest";
import { z } from "zod";
import { createApp } from "../src/app";
import type { MessageChatAccessRepositoryPort } from "../src/repositories/chat.repository";
import type { FirestoreMessageRepositoryPort } from "../src/repositories/firestore.repository";
import type {
  MessageDocument,
  MessageRecord,
  LastSeenDocument,
  NewMessage,
  ReadReceiptDocument
} from "../src/models/firestore";
import { MarkMessageReadService } from "../src/services/mark-message-read.service";

const chatId = "00000000-0000-4000-8000-000000000010";
const userId = "00000000-0000-4000-8000-000000000001";
const messageId = "firestore-message-001";
const message: MessageDocument = {
  senderId: userId,
  text: "Hello",
  createdAt: new Timestamp(1_700_000_000, 0)
};

const successResponseSchema = z.strictObject({
  success: z.literal(true),
  message: z.string(),
  data: z.strictObject({
    chatId: z.uuid(),
    messageId: z.string(),
    userId: z.uuid(),
    readAt: z.string()
  })
});

const failureResponseSchema = z.strictObject({
  success: z.literal(false),
  message: z.string(),
  data: z.null()
});

class StubChatAccessRepository implements MessageChatAccessRepositoryPort {
  public chatExists = true;
  public userExists = true;
  public isMember = true;
  public readonly calls: string[] = [];

  public findChatById(requestedChatId: string): Promise<{ id: string } | null> {
    this.calls.push(`chat:${requestedChatId}`);
    return Promise.resolve(this.chatExists ? { id: requestedChatId } : null);
  }

  public findUserById(requestedUserId: string): Promise<{ id: string } | null> {
    this.calls.push(`user:${requestedUserId}`);
    return Promise.resolve(this.userExists ? { id: requestedUserId } : null);
  }

  public isChatMember(requestedChatId: string, requestedUserId: string): Promise<boolean> {
    this.calls.push(`member:${requestedChatId}:${requestedUserId}`);
    return Promise.resolve(this.isMember);
  }
}

class StubFirestoreMessageRepository implements FirestoreMessageRepositoryPort {
  public readonly messages = new Map<string, MessageDocument>();
  public readonly receipts = new Map<string, ReadReceiptDocument>();
  public readonly receiptWrites: string[] = [];
  public readonly messageReads: string[] = [];

  public constructor() {
    this.messages.set(`${chatId}/${messageId}`, message);
  }

  public createMessage(_newMessage: NewMessage): Promise<string> {
    return Promise.resolve("created-message-id");
  }

  public getMessage(
    requestedChatId: string,
    requestedMessageId: string
  ): Promise<MessageDocument | null> {
    this.messageReads.push(`${requestedChatId}/${requestedMessageId}`);
    return Promise.resolve(this.messages.get(`${requestedChatId}/${requestedMessageId}`) ?? null);
  }

  public listMessages(_requestedChatId: string, _limit: number): Promise<MessageRecord[]> {
    return Promise.resolve([]);
  }

  public setReadReceipt(
    requestedChatId: string,
    requestedMessageId: string,
    requestedUserId: string
  ): Promise<void> {
    const key = `${requestedChatId}/${requestedMessageId}/${requestedUserId}`;
    this.receiptWrites.push(key);
    if (!this.receipts.has(key)) {
      this.receipts.set(key, {
        userId: requestedUserId,
        readAt: new Timestamp(1_700_000_001, 123_456_789)
      });
    }
    return Promise.resolve();
  }

  public getReadReceipt(
    requestedChatId: string,
    requestedMessageId: string,
    requestedUserId: string
  ): Promise<ReadReceiptDocument | null> {
    const key = `${requestedChatId}/${requestedMessageId}/${requestedUserId}`;
    return Promise.resolve(this.receipts.get(key) ?? null);
  }

  public setLastSeen(): Promise<void> {
    return Promise.resolve();
  }

  public getLastSeen(): Promise<LastSeenDocument | null> {
    return Promise.resolve(null);
  }
}

function createFixture() {
  const chatRepository = new StubChatAccessRepository();
  const firestoreRepository = new StubFirestoreMessageRepository();
  const service = new MarkMessageReadService(chatRepository, firestoreRepository);
  const app = createApp({ markMessageReadService: service });
  return { app, chatRepository, firestoreRepository };
}

describe("POST /chat/:chatId/message/:messageId/read", () => {
  it("marks a message read with a server timestamp and preserves it on repeated requests", async () => {
    const fixture = createFixture();
    const url = `/chat/${chatId.toUpperCase()}/message/${messageId}/read`;
    const firstResponse = await request(fixture.app)
      .post(url)
      .send({ userId: userId.toUpperCase() });
    const secondResponse = await request(fixture.app).post(url).send({ userId });
    const first = successResponseSchema.parse(firstResponse.body);
    const second = successResponseSchema.parse(secondResponse.body);

    expect(firstResponse.status).toBe(200);
    expect(secondResponse.status).toBe(200);
    expect(first.data).toEqual({
      chatId,
      messageId,
      userId,
      readAt: "2023-11-14T22:13:21.123456789Z"
    });
    expect(second.data.readAt).toBe(first.data.readAt);
    expect(fixture.firestoreRepository.receiptWrites).toEqual([`${chatId}/${messageId}/${userId}`]);
  });

  it("returns 400 for invalid path IDs, missing or invalid user IDs, and invalid Firestore message IDs", async () => {
    const fixture = createFixture();
    const app = fixture.app;
    const responses = await Promise.all([
      request(app).post(`/chat/not-a-uuid/message/${messageId}/read`).send({ userId }),
      request(app).post(`/chat/${chatId}/message/__reserved__/read`).send({ userId }),
      request(app).post(`/chat/${chatId}/message/${messageId}/read`).send({}),
      request(app).post(`/chat/${chatId}/message/${messageId}/read`).send({ userId: "not-a-uuid" }),
      request(app)
        .post(`/chat/${chatId}/message/${messageId}/read`)
        .send({ userId, readAt: "2026-12-25T00:00:00Z" })
    ]);

    expect(responses.map((response) => response.status)).toEqual([400, 400, 400, 400, 400]);
    responses.forEach((response) => {
      expect(failureResponseSchema.parse(response.body).success).toBe(false);
    });
    expect(fixture.firestoreRepository.messageReads).toHaveLength(0);
    expect(fixture.firestoreRepository.receiptWrites).toHaveLength(0);
  });

  it("returns 403 for a non-member before reading or writing Firestore", async () => {
    const fixture = createFixture();
    fixture.chatRepository.isMember = false;
    const response = await request(fixture.app)
      .post(`/chat/${chatId}/message/${messageId}/read`)
      .send({ userId });

    expect(response.status).toBe(403);
    expect(fixture.firestoreRepository.messageReads).toHaveLength(0);
    expect(fixture.firestoreRepository.receiptWrites).toHaveLength(0);
  });

  it("returns 404 for missing chat, user, or message", async () => {
    const missingChat = createFixture();
    missingChat.chatRepository.chatExists = false;
    const chatResponse = await request(missingChat.app)
      .post(`/chat/${chatId}/message/${messageId}/read`)
      .send({ userId });

    const missingUser = createFixture();
    missingUser.chatRepository.userExists = false;
    const userResponse = await request(missingUser.app)
      .post(`/chat/${chatId}/message/${messageId}/read`)
      .send({ userId });

    const missingMessage = createFixture();
    const messageResponse = await request(missingMessage.app)
      .post(`/chat/${chatId}/message/not-stored/read`)
      .send({ userId });

    expect(chatResponse.status).toBe(404);
    expect(userResponse.status).toBe(404);
    expect(messageResponse.status).toBe(404);
    expect(missingMessage.firestoreRepository.receiptWrites).toHaveLength(0);
  });
});
