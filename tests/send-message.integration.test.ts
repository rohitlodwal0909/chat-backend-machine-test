import { randomUUID } from "node:crypto";
import { FirebaseError } from "firebase-admin/app";
import { Timestamp } from "firebase-admin/firestore";
import request from "supertest";
import { z } from "zod";
import { createApp } from "../src/app";
import { prisma } from "../src/config/prisma";
import type {
  LastSeenDocument,
  MessageDocument,
  NewMessage,
  ReadReceiptDocument
} from "../src/models/firestore";
import { PrismaChatRepository } from "../src/repositories/chat.repository";
import type { FirestoreMessageRepositoryPort } from "../src/repositories/firestore.repository";
import { SendMessageService } from "../src/services/send-message.service";
import { generateDirectKey } from "../src/utils/direct-chat-key";

const successResponseSchema = z.strictObject({
  success: z.literal(true),
  message: z.string(),
  data: z.strictObject({
    messageId: z.string(),
    chatId: z.uuid(),
    senderId: z.uuid(),
    text: z.string(),
    createdAt: z.string()
  })
});

const failureResponseSchema = z.strictObject({
  success: z.literal(false),
  message: z.string(),
  data: z.null()
});

class IsolatedFirestoreRepository implements FirestoreMessageRepositoryPort {
  public readonly writes: NewMessage[] = [];
  public readonly documents = new Map<string, MessageDocument>();
  public createFailure: Error | undefined;
  public readFailure: Error | undefined;

  public createMessage(message: NewMessage): Promise<string> {
    this.writes.push(message);
    if (this.createFailure) {
      throw this.createFailure;
    }

    const messageId = randomUUID();
    this.documents.set(`${message.chatId}/${messageId}`, {
      senderId: message.senderId,
      text: message.text,
      createdAt: Timestamp.now()
    });
    return Promise.resolve(messageId);
  }

  public getMessage(chatId: string, messageId: string): Promise<MessageDocument | null> {
    if (this.readFailure) {
      throw this.readFailure;
    }

    return Promise.resolve(this.documents.get(`${chatId}/${messageId}`) ?? null);
  }

  public listMessages(chatId: string): Promise<Array<MessageDocument & { id: string }>> {
    const prefix = `${chatId}/`;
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

describe("POST /chat/:chatId/message/send with MySQL and mocked Firestore", () => {
  let testUserIds: [string, string, string];
  let testChatId: string;
  let firestoreRepository: IsolatedFirestoreRepository;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    testUserIds = [randomUUID(), randomUUID(), randomUUID()];
    testChatId = randomUUID();

    await prisma.user.createMany({
      data: testUserIds.map((id, index) => ({
        id,
        name: `Phase 5 integration user ${String(index + 1)}`,
        email: `${id}@phase5.test`
      }))
    });
    await prisma.chat.create({
      data: {
        id: testChatId,
        directKey: generateDirectKey(testUserIds[0], testUserIds[1]),
        type: "DIRECT",
        chatMembers: {
          create: [{ userId: testUserIds[0] }, { userId: testUserIds[1] }]
        }
      }
    });

    firestoreRepository = new IsolatedFirestoreRepository();
    app = createApp({
      sendMessageService: new SendMessageService(new PrismaChatRepository(), firestoreRepository)
    });
  });

  afterEach(async () => {
    await prisma.chat.deleteMany({ where: { id: testChatId } });
    await prisma.user.deleteMany({ where: { id: { in: testUserIds } } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("checks real membership in MySQL and returns the created message with a timestamp", async () => {
    const senderId = testUserIds[0];
    const text = "مرحبا 👋\nनमस्ते\nSecond line";
    const response = await request(app)
      .post(`/chat/${testChatId.toUpperCase()}/message/send`)
      .send({ senderId: senderId.toUpperCase(), text });

    const body = successResponseSchema.parse(response.body);
    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      success: true,
      message: "Message sent",
      data: { chatId: testChatId, senderId, text }
    });
    expect(body.data.messageId).not.toBe("");
    expect(body.data.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{9}Z$/);
    expect(Number.isNaN(Date.parse(body.data.createdAt))).toBe(false);
    expect(firestoreRepository.writes).toEqual([{ chatId: testChatId, senderId, text }]);

    const chat = await prisma.chat.findUnique({
      where: { id: testChatId },
      include: { chatMembers: true }
    });
    expect(chat?.chatMembers.map((member) => member.userId).sort()).toEqual(
      testUserIds.slice(0, 2).sort()
    );
  });

  it("returns 400 for invalid UUIDs, missing fields, blank text, extra fields, and text over 5000 characters", async () => {
    const validBody = { senderId: testUserIds[0], text: "hello" };
    const responses = await Promise.all([
      request(app).post("/chat/not-a-uuid/message/send").send(validBody),
      request(app)
        .post(`/chat/${testChatId}/message/send`)
        .send({ senderId: "not-a-uuid", text: "hello" }),
      request(app).post(`/chat/${testChatId}/message/send`).send({ text: "hello" }),
      request(app).post(`/chat/${testChatId}/message/send`).send({ senderId: testUserIds[0] }),
      request(app)
        .post(`/chat/${testChatId}/message/send`)
        .send({ senderId: testUserIds[0], text: "  \n  " }),
      request(app)
        .post(`/chat/${testChatId}/message/send`)
        .send({ senderId: testUserIds[0], text: "x".repeat(5001) }),
      request(app)
        .post(`/chat/${testChatId}/message/send`)
        .send({ ...validBody, createdAt: "2026-01-01T00:00:00Z" })
    ]);

    expect(responses.map((response) => response.status)).toEqual([
      400, 400, 400, 400, 400, 400, 400
    ]);
    expect(firestoreRepository.writes).toHaveLength(0);
  });

  it("returns 404 for a missing chat or sender", async () => {
    const missingChat = await request(app)
      .post(`/chat/${randomUUID()}/message/send`)
      .send({ senderId: testUserIds[0], text: "hello" });
    const missingSender = await request(app)
      .post(`/chat/${testChatId}/message/send`)
      .send({ senderId: randomUUID(), text: "hello" });

    expect(missingChat.status).toBe(404);
    expect(missingSender.status).toBe(404);
    expect(firestoreRepository.writes).toHaveLength(0);
  });

  it("rejects a real MySQL non-member before attempting a Firestore write", async () => {
    const response = await request(app)
      .post(`/chat/${testChatId}/message/send`)
      .send({ senderId: testUserIds[2], text: "hello" });

    expect(response.status).toBe(403);
    expect(firestoreRepository.writes).toHaveLength(0);
  });

  it("maps a Firestore failure to a safe response and performs one write attempt", async () => {
    firestoreRepository.createFailure = new FirebaseError({
      code: "firestore/unavailable",
      message: "provider secret detail"
    });
    const response = await request(app)
      .post(`/chat/${testChatId}/message/send`)
      .send({ senderId: testUserIds[0], text: "hello" });

    expect(response.status).toBe(503);
    expect(failureResponseSchema.parse(response.body).message).toBe(
      "Firebase service temporarily unavailable"
    );
    expect(response.text).not.toContain("provider secret detail");
    expect(firestoreRepository.writes).toHaveLength(1);
  });

  it("creates distinct message IDs for repeated valid requests", async () => {
    const first = await request(app)
      .post(`/chat/${testChatId}/message/send`)
      .send({ senderId: testUserIds[0], text: "first" });
    const second = await request(app)
      .post(`/chat/${testChatId}/message/send`)
      .send({ senderId: testUserIds[0], text: "second" });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(successResponseSchema.parse(first.body).data.messageId).not.toBe(
      successResponseSchema.parse(second.body).data.messageId
    );
    expect(firestoreRepository.documents.size).toBe(2);
  });
});
