import { Prisma } from "@prisma/client";
import { AppError } from "../src/errors/app-error";
import {
  isDirectKeyUniqueConflict,
  type DirectChatReference,
  type DirectChatRepositoryPort
} from "../src/repositories/chat.repository";
import { DirectChatService } from "../src/services/direct-chat.service";
import { generateDirectKey } from "../src/utils/direct-chat-key";

const userAId = "00000000-0000-4000-8000-000000000001";
const userBId = "00000000-0000-4000-8000-000000000002";

class StubDirectChatRepository implements DirectChatRepositoryPort {
  public existingUserIds: readonly string[] = [userAId, userBId];
  public existingChat: DirectChatReference | null = null;
  public createdChat: DirectChatReference = { id: "00000000-0000-4000-8000-000000000010" };
  public createError: Error | undefined;
  public createdDirectKey: string | undefined;
  public createdUserIds: readonly [string, string] | undefined;

  public findExistingUserIds(): Promise<readonly string[]> {
    return Promise.resolve(this.existingUserIds);
  }

  public findDirectChatByKey(): Promise<DirectChatReference | null> {
    return Promise.resolve(this.existingChat);
  }

  public createDirectChat(
    directKey: string,
    userIds: readonly [string, string]
  ): Promise<DirectChatReference> {
    this.createdDirectKey = directKey;
    this.createdUserIds = userIds;
    if (this.createError !== undefined) {
      throw this.createError;
    }

    return Promise.resolve(this.createdChat);
  }
}

function uniqueConflict(target: unknown): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "6.19.3",
    meta: { target }
  });
}

describe("DirectChatService", () => {
  it("creates a direct chat with normalized, sorted IDs", async () => {
    const repository = new StubDirectChatRepository();
    const service = new DirectChatService(repository);

    const result = await service.createOrGet({
      userAId: userBId.toUpperCase(),
      userBId: userAId
    });

    expect(result).toEqual({ chatId: repository.createdChat.id, created: true });
    expect(repository.createdDirectKey).toBe(generateDirectKey(userAId, userBId));
    expect(repository.createdUserIds).toEqual([userAId, userBId]);
  });

  it("returns an existing chat without creating another", async () => {
    const repository = new StubDirectChatRepository();
    repository.existingChat = { id: "00000000-0000-4000-8000-000000000011" };
    const service = new DirectChatService(repository);

    const result = await service.createOrGet({ userAId, userBId });

    expect(result).toEqual({ chatId: repository.existingChat.id, created: false });
    expect(repository.createdDirectKey).toBeUndefined();
  });

  it("returns the concurrent winner after a directKey P2002 conflict", async () => {
    const repository = new StubDirectChatRepository();
    const winner = { id: "00000000-0000-4000-8000-000000000012" };
    repository.createError = uniqueConflict(["direct_key"]);
    repository.findDirectChatByKey = () => Promise.resolve(winner);
    const service = new DirectChatService(repository);

    await expect(service.createOrGet({ userAId, userBId })).resolves.toEqual({
      chatId: winner.id,
      created: false
    });
  });

  it("does not treat another unique constraint as the direct chat race", async () => {
    const repository = new StubDirectChatRepository();
    const emailConflict = uniqueConflict(["email"]);
    repository.createError = emailConflict;
    const service = new DirectChatService(repository);

    await expect(service.createOrGet({ userAId, userBId })).rejects.toBe(emailConflict);
  });

  it("identifies only directKey unique constraints", () => {
    expect(isDirectKeyUniqueConflict(uniqueConflict(["direct_key"]))).toBe(true);
    expect(isDirectKeyUniqueConflict(uniqueConflict("chats_direct_key_key"))).toBe(true);
    expect(isDirectKeyUniqueConflict(uniqueConflict(["email"]))).toBe(false);
  });

  it("rejects missing users and identical IDs", async () => {
    const missingUserRepository = new StubDirectChatRepository();
    missingUserRepository.existingUserIds = [userAId];
    const missingUserService = new DirectChatService(missingUserRepository);

    await expect(missingUserService.createOrGet({ userAId, userBId })).rejects.toMatchObject({
      statusCode: 404
    });

    const sameUserService = new DirectChatService(new StubDirectChatRepository());
    await expect(
      sameUserService.createOrGet({ userAId, userBId: userAId.toUpperCase() })
    ).rejects.toBeInstanceOf(AppError);
  });
});
