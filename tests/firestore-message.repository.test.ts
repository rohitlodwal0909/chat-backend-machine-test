import { FieldPath, FieldValue, Timestamp, type WithFieldValue } from "firebase-admin/firestore";
import { FirebaseError } from "firebase-admin/app";
import {
  FirestoreRepository,
  type FirestoreMessageDocumentReference,
  type FirestoreLastSeenTransaction,
  type FirestoreMessageQuery,
  type FirestoreMessageReferences
} from "../src/repositories/firestore.repository";
import type {
  LastSeenDocument,
  MessageDocument,
  MessageRecord,
  ReadReceiptDocument
} from "../src/models/firestore";

interface FirestoreRepositoryTestState {
  references: FirestoreMessageReferences;
  writes: Array<WithFieldValue<MessageDocument>>;
  collectionChatIds: string[];
  documentRequests: Array<{ chatId: string; messageId: string }>;
  orderCalls: Array<{ fieldPath: string | FieldPath; direction?: "asc" | "desc" }>;
  requestedLimit: () => number | undefined;
  createCallCount: () => number;
  readReceiptCreateCount: () => number;
  readReceipts: Map<string, ReadReceiptDocument>;
  lastSeenRecords: Map<string, LastSeenDocument>;
  lastSeenSetCount: () => number;
}

function createTestState(
  storedMessage: MessageDocument,
  createFailure?: Error,
  listedMessages: MessageRecord[] = []
): FirestoreRepositoryTestState {
  const writes: Array<WithFieldValue<MessageDocument>> = [];
  const collectionChatIds: string[] = [];
  const documentRequests: Array<{ chatId: string; messageId: string }> = [];
  const orderCalls: Array<{ fieldPath: string | FieldPath; direction?: "asc" | "desc" }> = [];
  let createCalls = 0;
  let readReceiptCreateCalls = 0;
  let generatedIds = 0;
  let limitValue: number | undefined;
  let lastSeenSets = 0;
  const readReceipts = new Map<string, ReadReceiptDocument>();
  const lastSeenRecords = new Map<string, LastSeenDocument>();

  const query: FirestoreMessageQuery = {
    orderBy: (fieldPath, direction) => {
      orderCalls.push({ fieldPath, ...(direction ? { direction } : {}) });
      return query;
    },
    limit: (limit) => {
      limitValue = limit;
      return query;
    },
    get: () =>
      Promise.resolve({
        docs: listedMessages
          .slice(0, limitValue ?? listedMessages.length)
          .map(({ id, ...data }) => ({ id, data: () => data }))
      })
  };

  function createReference(messageId: string): FirestoreMessageDocumentReference {
    return {
      id: messageId,
      create: (data) => {
        createCalls += 1;
        if (createFailure) {
          return Promise.reject(createFailure);
        }

        writes.push(data);
        return Promise.resolve(undefined);
      },
      get: () => Promise.resolve({ data: () => storedMessage })
    };
  }

  const references: FirestoreMessageReferences = {
    messagesCollectionRef: (chatId) => {
      collectionChatIds.push(chatId);
      return {
        doc: () => {
          generatedIds += 1;
          return createReference(`generated-message-${String(generatedIds)}`);
        },
        orderBy: (fieldPath, direction) => {
          orderCalls.push({ fieldPath, ...(direction ? { direction } : {}) });
          return query;
        }
      };
    },
    messageDocumentRef: (chatId, messageId) => {
      documentRequests.push({ chatId, messageId });
      return createReference(messageId);
    },
    readReceiptDocumentRef: (chatId, messageId, userId) => {
      const key = `${chatId}/${messageId}/${userId}`;
      return {
        create: () => {
          readReceiptCreateCalls += 1;
          if (readReceipts.has(key)) {
            return Promise.reject(
              new FirebaseError({
                code: "firestore/already-exists",
                message: "The read receipt already exists."
              })
            );
          }

          readReceipts.set(key, {
            userId,
            readAt: new Timestamp(1_700_000_001, 321_654_987)
          });
          return Promise.resolve(undefined);
        },
        get: () => Promise.resolve({ data: () => readReceipts.get(key) })
      };
    },
    getLastSeen: (chatId, userId) =>
      Promise.resolve(lastSeenRecords.get(`${chatId}/${userId}`) ?? null),
    runLastSeenTransaction: async (chatId, userId, operation) => {
      const key = `${chatId}/${userId}`;
      const transaction: FirestoreLastSeenTransaction = {
        get: () =>
          Promise.resolve({
            exists: lastSeenRecords.has(key),
            data: () => lastSeenRecords.get(key)
          }),
        set: (data) => {
          if (
            typeof data.userId !== "string" ||
            typeof data.messageId !== "string" ||
            !(data.messageCreatedAt instanceof Timestamp)
          ) {
            throw new Error("Invalid last-seen transaction data in test fixture.");
          }
          lastSeenSets += 1;
          lastSeenRecords.set(key, {
            userId: data.userId,
            messageId: data.messageId,
            messageCreatedAt: data.messageCreatedAt,
            updatedAt: new Timestamp(1_700_000_100 + lastSeenSets, 0)
          });
        }
      };
      await operation(transaction);
    }
  };

  return {
    references,
    writes,
    collectionChatIds,
    documentRequests,
    orderCalls,
    requestedLimit: () => limitValue,
    createCallCount: () => createCalls,
    readReceiptCreateCount: () => readReceiptCreateCalls,
    readReceipts,
    lastSeenRecords,
    lastSeenSetCount: () => lastSeenSets
  };
}

describe("FirestoreRepository message storage", () => {
  const storedMessage: MessageDocument = {
    senderId: "00000000-0000-4000-8000-000000000001",
    text: "Hello Bob!",
    createdAt: new Timestamp(1_700_000_000, 987_654_321)
  };

  it("generates a Firestore document ID and writes a server timestamp", async () => {
    const state = createTestState(storedMessage);
    const repository = new FirestoreRepository(state.references);

    const messageId = await repository.createMessage({
      chatId: "00000000-0000-4000-8000-000000000010",
      senderId: storedMessage.senderId,
      text: storedMessage.text
    });

    expect(messageId).toBe("generated-message-1");
    expect(state.collectionChatIds).toEqual(["00000000-0000-4000-8000-000000000010"]);
    expect(state.createCallCount()).toBe(1);
    expect(state.writes).toHaveLength(1);
    const write = state.writes[0];
    expect(write?.senderId).toBe(storedMessage.senderId);
    expect(write?.text).toBe(storedMessage.text);
    expect(write?.createdAt).toBeInstanceOf(FieldValue);
    expect(write?.createdAt).not.toBeInstanceOf(Timestamp);
  });

  it("reads the committed document to obtain its resolved timestamp", async () => {
    const state = createTestState(storedMessage);
    const repository = new FirestoreRepository(state.references);

    const result = await repository.getMessage("chat-id", "message-id");

    expect(state.documentRequests).toEqual([{ chatId: "chat-id", messageId: "message-id" }]);
    expect(result).toEqual(storedMessage);
    expect(result?.createdAt).toBe(storedMessage.createdAt);
  });

  it("uses a new generated ID for each message and does not retry failed writes", async () => {
    const state = createTestState(storedMessage);
    const repository = new FirestoreRepository(state.references);
    const message = {
      chatId: "chat-id",
      senderId: storedMessage.senderId,
      text: storedMessage.text
    };

    const firstId = await repository.createMessage(message);
    const secondId = await repository.createMessage(message);
    expect(firstId).not.toBe(secondId);

    const failure = new Error("temporary write failure");
    const failedState = createTestState(storedMessage, failure);
    const failedRepository = new FirestoreRepository(failedState.references);
    await expect(failedRepository.createMessage(message)).rejects.toBe(failure);
    expect(failedState.createCallCount()).toBe(1);
  });

  it("fetches the latest page with timestamp and document ID ordering, then returns it chronologically", async () => {
    const senderId = storedMessage.senderId;
    const oldest: MessageRecord = {
      id: "message-a",
      senderId,
      text: "oldest",
      createdAt: new Timestamp(100, 0)
    };
    const tiedEarlierId: MessageRecord = {
      id: "message-b",
      senderId,
      text: "same timestamp, lower ID",
      createdAt: new Timestamp(200, 456_789_123)
    };
    const tiedLaterId: MessageRecord = {
      id: "message-c",
      senderId,
      text: "same timestamp, higher ID",
      createdAt: new Timestamp(200, 456_789_123)
    };
    const newest: MessageRecord = {
      id: "message-d",
      senderId,
      text: "newest",
      createdAt: new Timestamp(300, 0)
    };
    const state = createTestState(storedMessage, undefined, [
      newest,
      tiedLaterId,
      tiedEarlierId,
      oldest
    ]);
    const repository = new FirestoreRepository(state.references);

    const messages = await repository.listMessages("chat-id", 3);

    expect(state.requestedLimit()).toBe(3);
    expect(state.orderCalls).toHaveLength(2);
    expect(state.orderCalls[0]).toEqual({ fieldPath: "createdAt", direction: "desc" });
    expect(state.orderCalls[1]?.fieldPath).toBeInstanceOf(FieldPath);
    expect(state.orderCalls[1]?.direction).toBe("desc");
    expect(messages.map((message) => message.id)).toEqual(["message-b", "message-c", "message-d"]);
    expect(messages[0]?.createdAt.nanoseconds).toBe(456_789_123);
  });

  it("creates a read receipt once and preserves its original timestamp on repeated writes", async () => {
    const state = createTestState(storedMessage);
    const repository = new FirestoreRepository(state.references);

    await repository.setReadReceipt("chat-id", "message-id", storedMessage.senderId);
    const initialReceipt = await repository.getReadReceipt(
      "chat-id",
      "message-id",
      storedMessage.senderId
    );
    await repository.setReadReceipt("chat-id", "message-id", storedMessage.senderId);
    const repeatedReceipt = await repository.getReadReceipt(
      "chat-id",
      "message-id",
      storedMessage.senderId
    );

    expect(state.readReceiptCreateCount()).toBe(2);
    expect(repeatedReceipt).toEqual(initialReceipt);
    expect(repeatedReceipt?.readAt).toEqual(new Timestamp(1_700_000_001, 321_654_987));
  });

  it("updates last seen transactionally only when timestamp and document ID move forward", async () => {
    const state = createTestState(storedMessage);
    const repository = new FirestoreRepository(state.references);
    const userId = storedMessage.senderId;
    const firstTimestamp = new Timestamp(200, 500);

    await repository.setLastSeen("chat-id", userId, "message-z", firstTimestamp);
    const firstRecord = await repository.getLastSeen("chat-id", userId);
    await repository.setLastSeen("chat-id", userId, "message-z", firstTimestamp);
    await repository.setLastSeen("chat-id", userId, "message-a", firstTimestamp);
    await repository.setLastSeen(
      "chat-id",
      userId,
      "older-message",
      new Timestamp(199, 999_999_999)
    );
    const afterBackwardsWrites = await repository.getLastSeen("chat-id", userId);

    expect(state.lastSeenSetCount()).toBe(1);
    expect(afterBackwardsWrites).toEqual(firstRecord);

    await repository.setLastSeen("chat-id", userId, "message-zz", firstTimestamp);
    const afterTieBreakUpdate = await repository.getLastSeen("chat-id", userId);
    expect(state.lastSeenSetCount()).toBe(2);
    expect(afterTieBreakUpdate).toMatchObject({
      userId,
      messageId: "message-zz",
      messageCreatedAt: firstTimestamp
    });
  });
});
