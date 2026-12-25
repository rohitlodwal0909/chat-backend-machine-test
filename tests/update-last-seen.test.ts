import { Timestamp } from "firebase-admin/firestore";
import request from "supertest";
import { z } from "zod";
import { createApp } from "../src/app";
import type { MessageChatAccessRepositoryPort } from "../src/repositories/chat.repository";
import type { FirestoreMessageRepositoryPort } from "../src/repositories/firestore.repository";
import type {
  LastSeenDocument,
  MessageDocument,
  MessageRecord,
  NewMessage,
  ReadReceiptDocument
} from "../src/models/firestore";
import { UpdateLastSeenService } from "../src/services/update-last-seen.service";

const chatId = "00000000-0000-4000-8000-000000000010";
const userId = "00000000-0000-4000-8000-000000000001";
const messageId = "message-newer";
const newerTimestamp = new Timestamp(1_700_000_001, 456_789_123);

const successResponseSchema = z.strictObject({
  success: z.literal(true),
  message: z.string(),
  data: z.strictObject({
    chatId: z.uuid(),
    userId: z.uuid(),
    messageId: z.string(),
    messageCreatedAt: z.string(),
    updatedAt: z.string()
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

function comparePosition(
  messageCreatedAt: Timestamp,
  candidateMessageId: string,
  current: LastSeenDocument
): number {
  if (messageCreatedAt.seconds !== current.messageCreatedAt.seconds) {
    return messageCreatedAt.seconds < current.messageCreatedAt.seconds ? -1 : 1;
  }
  if (messageCreatedAt.nanoseconds !== current.messageCreatedAt.nanoseconds) {
    return messageCreatedAt.nanoseconds < current.messageCreatedAt.nanoseconds ? -1 : 1;
  }
  if (candidateMessageId === current.messageId) {
    return 0;
  }
  return candidateMessageId < current.messageId ? -1 : 1;
}

class StubFirestoreMessageRepository implements FirestoreMessageRepositoryPort {
  public readonly messages = new Map<string, MessageDocument>();
  public readonly lastSeenRecords = new Map<string, LastSeenDocument>();
  public readonly lastSeenWrites: Array<{ messageId: string; messageCreatedAt: Timestamp }> = [];

  public constructor() {
    this.messages.set(`${chatId}/${messageId}`, {
      senderId: userId,
      text: "newer message",
      createdAt: newerTimestamp
    });
    this.messages.set(`${chatId}/message-older`, {
      senderId: userId,
      text: "older message",
      createdAt: new Timestamp(1_700_000_000, 999_999_999)
    });
  }

  public createMessage(_message: NewMessage): Promise<string> {
    return Promise.resolve("created-message-id");
  }

  public getMessage(
    requestedChatId: string,
    requestedMessageId: string
  ): Promise<MessageDocument | null> {
    return Promise.resolve(this.messages.get(`${requestedChatId}/${requestedMessageId}`) ?? null);
  }

  public listMessages(_requestedChatId: string, _limit: number): Promise<MessageRecord[]> {
    return Promise.resolve([]);
  }

  public setReadReceipt(): Promise<void> {
    return Promise.resolve();
  }

  public getReadReceipt(): Promise<ReadReceiptDocument | null> {
    return Promise.resolve(null);
  }

  public setLastSeen(
    requestedChatId: string,
    requestedUserId: string,
    requestedMessageId: string,
    messageCreatedAt: Timestamp
  ): Promise<void> {
    const key = `${requestedChatId}/${requestedUserId}`;
    const current = this.lastSeenRecords.get(key);
    if (current && comparePosition(messageCreatedAt, requestedMessageId, current) <= 0) {
      return Promise.resolve();
    }

    this.lastSeenWrites.push({
      messageId: requestedMessageId,
      messageCreatedAt
    });
    this.lastSeenRecords.set(key, {
      userId: requestedUserId,
      messageId: requestedMessageId,
      messageCreatedAt,
      updatedAt: new Timestamp(1_700_000_100 + this.lastSeenWrites.length, 0)
    });
    return Promise.resolve();
  }

  public getLastSeen(
    requestedChatId: string,
    requestedUserId: string
  ): Promise<LastSeenDocument | null> {
    return Promise.resolve(
      this.lastSeenRecords.get(`${requestedChatId}/${requestedUserId}`) ?? null
    );
  }
}

function createFixture() {
  const chatRepository = new StubChatAccessRepository();
  const firestoreRepository = new StubFirestoreMessageRepository();
  const service = new UpdateLastSeenService(chatRepository, firestoreRepository);
  const app = createApp({ updateLastSeenService: service });
  return { app, chatRepository, firestoreRepository };
}

describe("POST /chat/:chatId/lastseen", () => {
  it("stores the selected message timestamp and is idempotent for repeated requests", async () => {
    const fixture = createFixture();
    const firstResponse = await request(fixture.app)
      .post(`/chat/${chatId.toUpperCase()}/lastseen`)
      .send({ userId: userId.toUpperCase(), messageId });
    const secondResponse = await request(fixture.app)
      .post(`/chat/${chatId}/lastseen`)
      .send({ userId, messageId });
    const first = successResponseSchema.parse(firstResponse.body);
    const second = successResponseSchema.parse(secondResponse.body);

    expect(firstResponse.status).toBe(200);
    expect(secondResponse.status).toBe(200);
    expect(first.data).toMatchObject({
      chatId,
      userId,
      messageId,
      messageCreatedAt: "2023-11-14T22:13:21.456789123Z"
    });
    expect(second.data).toEqual(first.data);
    expect(fixture.firestoreRepository.lastSeenWrites).toHaveLength(1);
    expect(fixture.chatRepository.calls).toEqual([
      `chat:${chatId}`,
      `user:${userId}`,
      `member:${chatId}:${userId}`,
      `chat:${chatId}`,
      `user:${userId}`,
      `member:${chatId}:${userId}`
    ]);
  });

  it("does not move last seen backwards to an older message", async () => {
    const fixture = createFixture();
    const firstResponse = await request(fixture.app)
      .post(`/chat/${chatId}/lastseen`)
      .send({ userId, messageId });
    const backwardResponse = await request(fixture.app)
      .post(`/chat/${chatId}/lastseen`)
      .send({ userId, messageId: "message-older" });

    expect(firstResponse.status).toBe(200);
    expect(backwardResponse.status).toBe(200);
    expect(successResponseSchema.parse(backwardResponse.body).data.messageId).toBe(messageId);
    expect(fixture.firestoreRepository.lastSeenWrites).toHaveLength(1);
  });

  it("returns 400 for invalid IDs, missing fields, and extra body fields", async () => {
    const fixture = createFixture();
    const responses = await Promise.all([
      request(fixture.app).post("/chat/not-a-uuid/lastseen").send({ userId, messageId }),
      request(fixture.app).post(`/chat/${chatId}/lastseen`).send({ userId }),
      request(fixture.app)
        .post(`/chat/${chatId}/lastseen`)
        .send({ userId: "not-a-uuid", messageId }),
      request(fixture.app)
        .post(`/chat/${chatId}/lastseen`)
        .send({ userId, messageId: "__reserved__" }),
      request(fixture.app)
        .post(`/chat/${chatId}/lastseen`)
        .send({ userId, messageId, updatedAt: "2026-12-25T00:00:00Z" })
    ]);

    expect(responses.map((response) => response.status)).toEqual([400, 400, 400, 400, 400]);
    responses.forEach((response) => {
      expect(failureResponseSchema.parse(response.body).success).toBe(false);
    });
    expect(fixture.firestoreRepository.lastSeenWrites).toHaveLength(0);
  });

  it("returns 403 for a non-member and 404 for missing records", async () => {
    const nonMember = createFixture();
    nonMember.chatRepository.isMember = false;
    const nonMemberResponse = await request(nonMember.app)
      .post(`/chat/${chatId}/lastseen`)
      .send({ userId, messageId });

    const missingChat = createFixture();
    missingChat.chatRepository.chatExists = false;
    const missingChatResponse = await request(missingChat.app)
      .post(`/chat/${chatId}/lastseen`)
      .send({ userId, messageId });

    const missingUser = createFixture();
    missingUser.chatRepository.userExists = false;
    const missingUserResponse = await request(missingUser.app)
      .post(`/chat/${chatId}/lastseen`)
      .send({ userId, messageId });

    const missingMessage = createFixture();
    const missingMessageResponse = await request(missingMessage.app)
      .post(`/chat/${chatId}/lastseen`)
      .send({ userId, messageId: "not-stored" });

    expect(nonMemberResponse.status).toBe(403);
    expect(missingChatResponse.status).toBe(404);
    expect(missingUserResponse.status).toBe(404);
    expect(missingMessageResponse.status).toBe(404);
    expect(nonMember.firestoreRepository.lastSeenWrites).toHaveLength(0);
    expect(missingMessage.firestoreRepository.lastSeenWrites).toHaveLength(0);
  });
});
