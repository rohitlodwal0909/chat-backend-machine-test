import type { Timestamp } from "firebase-admin/firestore";

export interface MessageDocument {
  [fieldName: string]: unknown;
  senderId: string;
  text: string;
  createdAt: Timestamp;
}

export interface ReadReceiptDocument {
  [fieldName: string]: unknown;
  userId: string;
  readAt: Timestamp;
}

export interface LastSeenDocument {
  [fieldName: string]: unknown;
  userId: string;
  messageId: string;
  messageCreatedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface NewMessage {
  chatId: string;
  senderId: string;
  text: string;
}

export interface MessageRecord extends MessageDocument {
  id: string;
}
