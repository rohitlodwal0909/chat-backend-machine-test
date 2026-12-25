import { randomUUID } from "node:crypto";
import { z } from "zod";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/config/prisma";
import { PrismaChatRepository } from "../src/repositories/chat.repository";
import { generateDirectKey } from "../src/utils/direct-chat-key";

const successResponseSchema = z.strictObject({
  success: z.literal(true),
  message: z.string(),
  data: z.strictObject({ chatId: z.uuid() })
});

const failureResponseSchema = z.strictObject({
  success: z.literal(false),
  message: z.string(),
  data: z.null()
});

const uuidSchema = z.uuid();

describe("POST /chat/create with MySQL", () => {
  let testUserIds: [string, string] = [randomUUID(), randomUUID()];
  let testDirectKeys: string[] = [];

  beforeEach(async () => {
    testUserIds = [randomUUID(), randomUUID()];
    testDirectKeys = [];
    await prisma.user.createMany({
      data: testUserIds.map((id, index) => ({
        id,
        name: `Phase 4 integration user ${String(index + 1)}`,
        email: `${id}@phase4.test`
      }))
    });
  });

  afterEach(async () => {
    try {
      const chats =
        testDirectKeys.length === 0
          ? []
          : await prisma.chat.findMany({
              where: { directKey: { in: testDirectKeys } },
              select: { id: true }
            });
      const chatIds = chats.map((chat) => chat.id);
      if (chatIds.length > 0) {
        await prisma.chatMember.deleteMany({ where: { chatId: { in: chatIds } } });
        await prisma.chat.deleteMany({ where: { id: { in: chatIds } } });
      }

      await prisma.user.deleteMany({ where: { id: { in: testUserIds } } });
    } finally {
      testDirectKeys = [];
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function postCreate(userAId: string, userBId: string) {
    return request(createApp()).post("/chat/create").send({ userAId, userBId });
  }

  function rememberPair(userAId: string, userBId: string): void {
    testDirectKeys.push(generateDirectKey(userAId, userBId));
  }

  it("creates a chat and exactly two memberships", async () => {
    const [userAId, userBId] = testUserIds;
    rememberPair(userAId, userBId);

    const response = await postCreate(userAId, userBId);
    const body = successResponseSchema.parse(response.body);

    expect(response.status).toBe(201);
    expect(uuidSchema.safeParse(body.data.chatId).success).toBe(true);
    const chat = await prisma.chat.findUnique({
      where: { id: body.data.chatId },
      include: { chatMembers: true }
    });
    expect(chat?.type).toBe("DIRECT");
    expect(chat?.directKey).toBe(generateDirectKey(userAId, userBId));
    expect(chat?.chatMembers).toHaveLength(2);
    expect(chat?.chatMembers.map((member) => member.userId).sort()).toEqual(
      [userAId, userBId].sort()
    );
  });

  it("returns the existing chat on repeat and reversed requests", async () => {
    const [userAId, userBId] = testUserIds;
    rememberPair(userAId, userBId);

    const firstResponse = await postCreate(userAId, userBId);
    const firstBody = successResponseSchema.parse(firstResponse.body);
    const repeatedResponse = await postCreate(userAId, userBId);
    const repeatedBody = successResponseSchema.parse(repeatedResponse.body);
    const reversedResponse = await postCreate(userBId, userAId);
    const reversedBody = successResponseSchema.parse(reversedResponse.body);

    expect(firstResponse.status).toBe(201);
    expect(repeatedResponse.status).toBe(200);
    expect(reversedResponse.status).toBe(200);
    expect(repeatedBody.data.chatId).toBe(firstBody.data.chatId);
    expect(reversedBody.data.chatId).toBe(firstBody.data.chatId);
  });

  it("returns 400 for invalid UUIDs, missing fields, and identical IDs", async () => {
    const [userAId] = testUserIds;
    const invalidResponse = await postCreate("not-a-uuid", randomUUID());
    const missingResponse = await request(createApp()).post("/chat/create").send({ userAId });
    const sameResponse = await postCreate(userAId, userAId.toUpperCase());

    expect(invalidResponse.status).toBe(400);
    expect(failureResponseSchema.parse(invalidResponse.body).success).toBe(false);
    expect(missingResponse.status).toBe(400);
    expect(failureResponseSchema.parse(missingResponse.body).success).toBe(false);
    expect(sameResponse.status).toBe(400);
    expect(failureResponseSchema.parse(sameResponse.body).success).toBe(false);
  });

  it("returns 404 when either user does not exist", async () => {
    const [existingUserId] = testUserIds;
    const missingResponse = await postCreate(existingUserId, randomUUID());

    expect(missingResponse.status).toBe(404);
    expect(failureResponseSchema.parse(missingResponse.body).message).toBe(
      "One or both users do not exist."
    );
  });

  it("returns one chat for concurrent and repeated requests", async () => {
    const [userAId, userBId] = testUserIds;
    const directKey = generateDirectKey(userAId, userBId);
    testDirectKeys.push(directKey);

    const responses = await Promise.all([
      postCreate(userAId, userBId),
      postCreate(userBId, userAId)
    ]);
    const bodies = responses.map((response) => successResponseSchema.parse(response.body));
    const chatIds = bodies.map((body) => body.data.chatId);
    const firstChatId = chatIds[0];
    const secondChatId = chatIds[1];

    if (firstChatId === undefined || secondChatId === undefined) {
      throw new Error("Concurrent direct chat responses did not include both chat IDs.");
    }

    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    expect(firstChatId).toBe(secondChatId);
    expect(await prisma.chat.count({ where: { directKey } })).toBe(1);
    expect(await prisma.chatMember.count({ where: { chatId: firstChatId } })).toBe(2);
  });

  it("rolls back the chat if membership creation fails", async () => {
    const [existingUserId] = testUserIds;
    const missingUserId = randomUUID();
    const directKey = generateDirectKey(existingUserId, missingUserId);
    testDirectKeys.push(directKey);
    const repository = new PrismaChatRepository();

    await expect(
      repository.createDirectChat(directKey, [existingUserId, missingUserId])
    ).rejects.toBeDefined();

    expect(await prisma.chat.findUnique({ where: { directKey } })).toBeNull();
  });
});
