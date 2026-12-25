import request from "supertest";
import { z } from "zod";
import { createApp } from "../src/app";
import type { UserChatSummary, UserChatsRepositoryPort } from "../src/repositories/chat.repository";
import { ListUserChatsService } from "../src/services/list-user-chats.service";

const userId = "00000000-0000-4000-8000-000000000001";
const chatId = "00000000-0000-4000-8000-000000000010";
const otherChatId = "00000000-0000-4000-8000-000000000011";
const unrelatedChatId = "00000000-0000-4000-8000-000000000012";

const successResponseSchema = z.strictObject({
  success: z.literal(true),
  message: z.string(),
  data: z.strictObject({
    chats: z.array(
      z.strictObject({
        chatId: z.uuid(),
        memberIds: z.array(z.uuid())
      })
    )
  })
});

const failureResponseSchema = z.strictObject({
  success: z.literal(false),
  message: z.string(),
  data: z.null()
});

class StubUserChatsRepository implements UserChatsRepositoryPort {
  public userExists = true;
  public chats: UserChatSummary[] = [];
  public readonly calls: string[] = [];

  public findUserChats(requestedUserId: string): Promise<UserChatSummary[] | null> {
    this.calls.push(requestedUserId);
    return Promise.resolve(
      this.userExists ? this.chats.filter((chat) => chat.memberIds.includes(requestedUserId)) : null
    );
  }
}

function createFixture(chats: UserChatSummary[] = []) {
  const repository = new StubUserChatsRepository();
  repository.chats = chats;
  const service = new ListUserChatsService(repository);
  return { app: createApp({ listUserChatsService: service }), repository };
}

describe("GET /user/:userId/chats", () => {
  it("returns all chats and member IDs without duplicate chats or members", async () => {
    const fixture = createFixture([
      { chatId, memberIds: [userId, "00000000-0000-4000-8000-000000000002"] },
      { chatId, memberIds: [userId] },
      { chatId: otherChatId, memberIds: [userId, "00000000-0000-4000-8000-000000000003"] },
      { chatId: unrelatedChatId, memberIds: ["00000000-0000-4000-8000-000000000002"] }
    ]);
    const response = await request(fixture.app).get(`/user/${userId.toUpperCase()}/chats`);

    expect(response.status).toBe(200);
    expect(successResponseSchema.parse(response.body).data.chats).toEqual([
      {
        chatId,
        memberIds: [userId, "00000000-0000-4000-8000-000000000002"]
      },
      {
        chatId: otherChatId,
        memberIds: [userId, "00000000-0000-4000-8000-000000000003"]
      }
    ]);
    expect(fixture.repository.calls).toEqual([userId]);
  });

  it("returns an empty array for an existing user with no chats", async () => {
    const fixture = createFixture();
    const response = await request(fixture.app).get(`/user/${userId}/chats`);

    expect(response.status).toBe(200);
    expect(successResponseSchema.parse(response.body).data.chats).toEqual([]);
    expect(fixture.repository.calls).toEqual([userId]);
  });

  it("returns 400 for an invalid UUID and 404 for a nonexistent user", async () => {
    const fixture = createFixture();
    const invalidResponse = await request(fixture.app).get("/user/not-a-uuid/chats");
    fixture.repository.userExists = false;
    const missingResponse = await request(fixture.app).get(`/user/${userId}/chats`);

    expect(invalidResponse.status).toBe(400);
    expect(failureResponseSchema.parse(invalidResponse.body).success).toBe(false);
    expect(missingResponse.status).toBe(404);
    expect(failureResponseSchema.parse(missingResponse.body).message).toBe("User not found.");
    expect(fixture.repository.calls).toEqual([userId]);
  });
});
