import {
  FieldPath,
  FieldValue,
  type Timestamp,
  type WithFieldValue
} from "firebase-admin/firestore";
import { getFirestoreClient } from "../config/firebase";
import type {
  LastSeenDocument,
  MessageDocument,
  MessageRecord,
  NewMessage,
  ReadReceiptDocument
} from "../models/firestore";
import {
  lastSeenDocumentRef,
  messageDocumentRef,
  messagesCollectionRef,
  readReceiptDocumentRef
} from "../firestore/references";

export interface FirestoreMessageDocumentReference {
  id: string;
  create(data: WithFieldValue<MessageDocument>): Promise<unknown>;
  get(): Promise<{ data(): MessageDocument | undefined }>;
}

export interface FirestoreMessageQuerySnapshot {
  docs: Array<{
    id: string;
    data(): MessageDocument | undefined;
  }>;
}

export interface FirestoreMessageQuery {
  orderBy(fieldPath: string | FieldPath, direction?: "asc" | "desc"): FirestoreMessageQuery;
  limit(limit: number): FirestoreMessageQuery;
  get(): Promise<FirestoreMessageQuerySnapshot>;
}

export interface FirestoreMessageCollectionReference {
  doc(): FirestoreMessageDocumentReference;
  orderBy(fieldPath: string | FieldPath, direction?: "asc" | "desc"): FirestoreMessageQuery;
}

export interface FirestoreReadReceiptDocumentReference {
  create(data: WithFieldValue<ReadReceiptDocument>): Promise<unknown>;
  get(): Promise<{ data(): ReadReceiptDocument | undefined }>;
}

export interface FirestoreLastSeenSnapshot {
  exists: boolean;
  data(): LastSeenDocument | undefined;
}

export interface FirestoreLastSeenTransaction {
  get(): Promise<FirestoreLastSeenSnapshot>;
  set(data: WithFieldValue<LastSeenDocument>): void;
}

export interface FirestoreMessageReferences {
  messagesCollectionRef(chatId: string): FirestoreMessageCollectionReference;
  messageDocumentRef(chatId: string, messageId: string): FirestoreMessageDocumentReference;
  readReceiptDocumentRef(
    chatId: string,
    messageId: string,
    userId: string
  ): FirestoreReadReceiptDocumentReference;
  getLastSeen(chatId: string, userId: string): Promise<LastSeenDocument | null>;
  runLastSeenTransaction(
    chatId: string,
    userId: string,
    operation: (transaction: FirestoreLastSeenTransaction) => Promise<void>
  ): Promise<void>;
}

export interface FirestoreMessageRepositoryPort {
  createMessage(message: NewMessage): Promise<string>;
  getMessage(chatId: string, messageId: string): Promise<MessageDocument | null>;
  listMessages(chatId: string, limit: number): Promise<MessageRecord[]>;
  setReadReceipt(chatId: string, messageId: string, userId: string): Promise<void>;
  getReadReceipt(
    chatId: string,
    messageId: string,
    userId: string
  ): Promise<ReadReceiptDocument | null>;
  setLastSeen(
    chatId: string,
    userId: string,
    messageId: string,
    messageCreatedAt: Timestamp
  ): Promise<void>;
  getLastSeen(chatId: string, userId: string): Promise<LastSeenDocument | null>;
}

const defaultMessageReferences: FirestoreMessageReferences = {
  messagesCollectionRef,
  messageDocumentRef,
  readReceiptDocumentRef,
  getLastSeen: async (chatId, userId) => {
    const snapshot = await lastSeenDocumentRef(chatId, userId).get();
    return snapshot.data() ?? null;
  },
  runLastSeenTransaction: async (chatId, userId, operation) => {
    const reference = lastSeenDocumentRef(chatId, userId);
    await getFirestoreClient().runTransaction(async (transaction) => {
      await operation({
        get: async () => {
          const snapshot = await transaction.get(reference);
          return { exists: snapshot.exists, data: () => snapshot.data() };
        },
        set: (data) => {
          transaction.set(reference, data);
        }
      });
    });
  }
};

function isAlreadyExistsError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }

  const code = error.code;
  if (code === 6 || code === "6") {
    return true;
  }

  if (typeof code !== "string") {
    return false;
  }

  const normalizedCode = code.toLowerCase().replaceAll("_", "-");
  return normalizedCode === "already-exists" || normalizedCode.endsWith("/already-exists");
}

function compareMessagePosition(
  messageCreatedAt: Timestamp,
  messageId: string,
  current: LastSeenDocument
): number {
  if (messageCreatedAt.seconds !== current.messageCreatedAt.seconds) {
    return messageCreatedAt.seconds < current.messageCreatedAt.seconds ? -1 : 1;
  }
  if (messageCreatedAt.nanoseconds !== current.messageCreatedAt.nanoseconds) {
    return messageCreatedAt.nanoseconds < current.messageCreatedAt.nanoseconds ? -1 : 1;
  }
  if (messageId === current.messageId) {
    return 0;
  }
  return messageId < current.messageId ? -1 : 1;
}

export class FirestoreRepository implements FirestoreMessageRepositoryPort {
  public constructor(
    private readonly references: FirestoreMessageReferences = defaultMessageReferences
  ) {}

  public async createMessage(message: NewMessage, messageId?: string): Promise<string> {
    const reference =
      messageId === undefined
        ? this.references.messagesCollectionRef(message.chatId).doc()
        : this.references.messageDocumentRef(message.chatId, messageId);

    await reference.create({
      senderId: message.senderId,
      text: message.text,
      createdAt: FieldValue.serverTimestamp()
    });

    return reference.id;
  }

  public async getMessage(chatId: string, messageId: string): Promise<MessageDocument | null> {
    const snapshot = await this.references.messageDocumentRef(chatId, messageId).get();
    return snapshot.data() ?? null;
  }

  public async listMessages(chatId: string, limit = 50): Promise<MessageRecord[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new RangeError("Message page size must be between 1 and 100");
    }

    const snapshot = await this.references
      .messagesCollectionRef(chatId)
      .orderBy("createdAt", "desc")
      .orderBy(FieldPath.documentId(), "desc")
      .limit(limit)
      .get();

    return snapshot.docs
      .map((document) => {
        const data = document.data();
        return data ? { id: document.id, ...data } : null;
      })
      .filter((message): message is MessageRecord => message !== null)
      .reverse();
  }

  public async setReadReceipt(chatId: string, messageId: string, userId: string): Promise<void> {
    try {
      await this.references.readReceiptDocumentRef(chatId, messageId, userId).create({
        userId,
        readAt: FieldValue.serverTimestamp()
      });
    } catch (error: unknown) {
      if (!isAlreadyExistsError(error)) {
        throw error;
      }
    }
  }

  public async getReadReceipt(
    chatId: string,
    messageId: string,
    userId: string
  ): Promise<ReadReceiptDocument | null> {
    const snapshot = await this.references.readReceiptDocumentRef(chatId, messageId, userId).get();
    return snapshot.data() ?? null;
  }

  public async setLastSeen(
    chatId: string,
    userId: string,
    messageId: string,
    messageCreatedAt: Timestamp
  ): Promise<void> {
    await this.references.runLastSeenTransaction(chatId, userId, async (transaction) => {
      const snapshot = await transaction.get();
      const current = snapshot.data();
      if (
        snapshot.exists &&
        current &&
        compareMessagePosition(messageCreatedAt, messageId, current) <= 0
      ) {
        return;
      }

      transaction.set({
        userId,
        messageId,
        messageCreatedAt,
        updatedAt: FieldValue.serverTimestamp()
      });
    });
  }

  public async getLastSeen(chatId: string, userId: string): Promise<LastSeenDocument | null> {
    return this.references.getLastSeen(chatId, userId);
  }
}
