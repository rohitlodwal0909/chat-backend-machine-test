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
  ReadReceiptDocument
} from "../src/models/firestore";
import { GetMessagesService } from "../src/services/get-messages.service";

const chatId = "00000000-0000-4000-8000-000000000010";
const senderId = "00000000-0000-4000-8000-000000000001";

const successResponseSchema = z.strictObject({
  success: z.literal(true),
  message: z.string(),
  data: z.strictObject({
    messages: z.array(
      z.strictObject({
        messageId: z.string(),
        chatId: z.uuid(),
        senderId: z.uuid(),
        text: z.string(),
        createdAt: z.string()
      })
    )
  })
});

const failureResponseSchema = z.strictObject({
  success: z.literal(false),
  message: z.string(),
  data: z.null()
});

class StubChatAccessRepository implements MessageChatAccessRepositoryPort {
  public chatExists = true;
  public readonly lookups: string[] = [];

  public findChatById(requestedChatId: string): Promise<{ id: string } | null> {
    this.lookups.push(requestedChatId);
    return Promise.resolve(this.chatExists ? { id: requestedChatId } : null);
  }

  public findUserById(userId: string): Promise<{ id: string } | null> {
    return Promise.resolve({ id: userId });
  }

  public isChatMember(): Promise<boolean> {
    return Promise.resolve(true);
  }
}

class StubFirestoreMessageRepository implements FirestoreMessageRepositoryPort {
  public readonly limitCalls: number[] = [];

  public constructor(public messages: MessageRecord[] = []) {}

  public createMessage(): Promise<string> {
    return Promise.resolve("new-message-id");
  }

  public getMessage(): Promise<MessageDocument | null> {
    return Promise.resolve(null);
  }

  public listMessages(_chatId: string, limit: number): Promise<MessageRecord[]> {
    this.limitCalls.push(limit);
    return Promise.resolve(this.messages.slice(0, limit));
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

function createFixture(messages: MessageRecord[] = []) {
  const chatRepository = new StubChatAccessRepository();
  const firestoreRepository = new StubFirestoreMessageRepository(messages);
  const service = new GetMessagesService(chatRepository, firestoreRepository);
  return { chatRepository, firestoreRepository, service };
}

describe("GetMessagesService and GET /chat/:chatId/messages", () => {
  it("returns chronological messages with full timestamp precision and the selected limit", async () => {
    const messages: MessageRecord[] = [
      {
        id: "message-a",
        senderId,
        text: "first",
        createdAt: new Timestamp(1_700_000_000, 123_456_789)
      },
      {
        id: "message-b",
        senderId,
        text: "second",
        createdAt: new Timestamp(1_700_000_001, 987_654_321)
      }
    ];
    const fixture = createFixture(messages);
    const response = await request(createApp({ getMessagesService: fixture.service }))
      .get(`/chat/${chatId.toUpperCase()}/messages`)
      .query({ limit: 2 });

    const body = successResponseSchema.parse(response.body);
    expect(response.status).toBe(200);
    expect(fixture.chatRepository.lookups).toEqual([chatId]);
    expect(fixture.firestoreRepository.limitCalls).toEqual([2]);
    expect(body.data.messages).toEqual([
      {
        messageId: "message-a",
        chatId,
        senderId,
        text: "first",
        createdAt: "2023-11-14T22:13:20.123456789Z"
      },
      {
        messageId: "message-b",
        chatId,
        senderId,
        text: "second",
        createdAt: "2023-11-14T22:13:21.987654321Z"
      }
    ]);
  });

  it("defaults the limit to 50 and returns an empty array for an empty chat", async () => {
    const fixture = createFixture();
    const response = await request(createApp({ getMessagesService: fixture.service })).get(
      `/chat/${chatId}/messages`
    );

    expect(response.status).toBe(200);
    expect(successResponseSchema.parse(response.body).data.messages).toEqual([]);
    expect(fixture.firestoreRepository.limitCalls).toEqual([50]);
  });

  it("returns 400 for invalid chat UUIDs and limits outside the integer range", async () => {
    const fixture = createFixture();
    const app = createApp({ getMessagesService: fixture.service });
    const responses = await Promise.all([
      request(app).get("/chat/not-a-uuid/messages"),
      request(app).get(`/chat/${chatId}/messages?limit=0`),
      request(app).get(`/chat/${chatId}/messages?limit=101`),
      request(app).get(`/chat/${chatId}/messages?limit=1.5`),
      request(app).get(`/chat/${chatId}/messages?limit=abc`),
      request(app).get(`/chat/${chatId}/messages?limit=2&limit=3`)
    ]);

    expect(responses.map((response) => response.status)).toEqual([400, 400, 400, 400, 400, 400]);
    responses.forEach((response) => {
      expect(failureResponseSchema.parse(response.body).success).toBe(false);
    });
    expect(fixture.firestoreRepository.limitCalls).toHaveLength(0);
  });

  it("returns 404 for a chat that does not exist without reading Firestore", async () => {
    const fixture = createFixture();
    fixture.chatRepository.chatExists = false;
    const response = await request(createApp({ getMessagesService: fixture.service })).get(
      `/chat/${chatId}/messages`
    );

    expect(response.status).toBe(404);
    expect(failureResponseSchema.parse(response.body).message).toBe("Chat not found.");
    expect(fixture.firestoreRepository.limitCalls).toHaveLength(0);
  });
});
