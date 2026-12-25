import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../config/prisma";

export interface DirectChatReference {
  id: string;
}

export interface DirectChatRepositoryPort {
  findExistingUserIds(userIds: readonly [string, string]): Promise<readonly string[]>;
  findDirectChatByKey(directKey: string): Promise<DirectChatReference | null>;
  createDirectChat(
    directKey: string,
    userIds: readonly [string, string]
  ): Promise<DirectChatReference>;
}

export interface MessageChatAccessRepositoryPort {
  findChatById(chatId: string): Promise<DirectChatReference | null>;
  findUserById(userId: string): Promise<DirectChatReference | null>;
  isChatMember(chatId: string, userId: string): Promise<boolean>;
}

export interface UserChatSummary {
  chatId: string;
  memberIds: string[];
}

export interface UserChatsRepositoryPort {
  findUserChats(userId: string): Promise<UserChatSummary[] | null>;
}

export class PrismaChatRepository
  implements DirectChatRepositoryPort, MessageChatAccessRepositoryPort, UserChatsRepositoryPort
{
  public constructor(private readonly client: PrismaClient = prisma) {}

  public async findExistingUserIds(userIds: readonly [string, string]): Promise<readonly string[]> {
    const users = await this.client.user.findMany({
      where: { id: { in: [userIds[0], userIds[1]] } },
      select: { id: true }
    });

    return users.map((user) => user.id);
  }

  public async findDirectChatByKey(directKey: string): Promise<DirectChatReference | null> {
    return this.client.chat.findUnique({
      where: { directKey },
      select: { id: true }
    });
  }

  public async findChatById(chatId: string): Promise<DirectChatReference | null> {
    return this.client.chat.findUnique({
      where: { id: chatId },
      select: { id: true }
    });
  }

  public async findUserById(userId: string): Promise<DirectChatReference | null> {
    return this.client.user.findUnique({
      where: { id: userId },
      select: { id: true }
    });
  }

  public async isChatMember(chatId: string, userId: string): Promise<boolean> {
    const membership = await this.client.chatMember.findUnique({
      where: { chatId_userId: { chatId, userId } },
      select: { userId: true }
    });

    return membership !== null;
  }

  public async findUserChats(userId: string): Promise<UserChatSummary[] | null> {
    const user = await this.client.user.findUnique({
      where: { id: userId },
      select: {
        chatMembers: {
          select: {
            chat: {
              select: {
                id: true,
                chatMembers: { select: { userId: true } }
              }
            }
          }
        }
      }
    });
    if (!user) {
      return null;
    }

    const chatsById = new Map<string, UserChatSummary>();
    for (const membership of user.chatMembers) {
      const chat = membership.chat;
      const memberIds = Array.from(new Set(chat.chatMembers.map((member) => member.userId))).sort();
      chatsById.set(chat.id, { chatId: chat.id, memberIds });
    }

    return Array.from(chatsById.values());
  }

  public async createDirectChat(
    directKey: string,
    userIds: readonly [string, string]
  ): Promise<DirectChatReference> {
    return this.client.$transaction(async (transaction) => {
      const chat = await transaction.chat.create({
        data: { directKey, type: "DIRECT" },
        select: { id: true }
      });

      await transaction.chatMember.createMany({
        data: [
          { chatId: chat.id, userId: userIds[0] },
          { chatId: chat.id, userId: userIds[1] }
        ]
      });

      return chat;
    });
  }
}

function isDirectKeyTarget(value: unknown): boolean {
  if (typeof value === "string") {
    return value
      .toLowerCase()
      .replace(/[^a-z]/g, "")
      .includes("directkey");
  }

  if (Array.isArray(value)) {
    return value.some((item: unknown) => isDirectKeyTarget(item));
  }

  return false;
}

export function isDirectKeyUniqueConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }

  return isDirectKeyTarget(error.meta?.["target"]) || isDirectKeyTarget(error.meta?.["constraint"]);
}
