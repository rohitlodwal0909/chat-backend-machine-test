import { closeFirebaseAdmin } from "../src/config/firebase";
import {
  chatDocumentRef,
  chatsCollectionRef,
  lastSeenDocumentRef,
  messageDocumentRef,
  messagesCollectionRef,
  readReceiptDocumentRef,
  readReceiptsCollectionRef
} from "../src/firestore/references";

describe("Firestore reference helpers", () => {
  afterAll(async () => {
    await closeFirebaseAdmin();
  });

  it("builds references under the required chat hierarchy", () => {
    expect(chatsCollectionRef().path).toBe("chats");
    expect(chatDocumentRef("chat-123").path).toBe("chats/chat-123");
    expect(messagesCollectionRef("chat-123").path).toBe("chats/chat-123/messages");
    expect(messageDocumentRef("chat-123", "message-456").path).toBe(
      "chats/chat-123/messages/message-456"
    );
    expect(readReceiptsCollectionRef("chat-123", "message-456").path).toBe(
      "chats/chat-123/messages/message-456/readReceipts"
    );
    expect(readReceiptDocumentRef("chat-123", "message-456", "user-789").path).toBe(
      "chats/chat-123/messages/message-456/readReceipts/user-789"
    );
    expect(lastSeenDocumentRef("chat-123", "user-789").path).toBe(
      "chats/chat-123/lastSeen/user-789"
    );
  });

  it("rejects document IDs that could add path segments", () => {
    expect(() => chatDocumentRef("chat/child")).toThrow("chatId must be a non-empty");
    expect(() => messageDocumentRef("chat-123", "")).toThrow("messageId must be a non-empty");
  });
});
