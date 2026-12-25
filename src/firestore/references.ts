import type { CollectionReference, DocumentReference } from "firebase-admin/firestore";
import { getFirestoreClient } from "../config/firebase";
import { lastSeenConverter, messageConverter, readReceiptConverter } from "./converters";
import type { LastSeenDocument, MessageDocument, ReadReceiptDocument } from "../models/firestore";

function documentId(value: string, fieldName: string): string {
  if (value.trim().length === 0 || value.includes("/")) {
    throw new TypeError(`${fieldName} must be a non-empty Firestore document ID`);
  }

  return value;
}

export function chatsCollectionRef(): CollectionReference {
  return getFirestoreClient().collection("chats");
}

export function chatDocumentRef(chatId: string): DocumentReference {
  return chatsCollectionRef().doc(documentId(chatId, "chatId"));
}

export function messagesCollectionRef(chatId: string): CollectionReference<MessageDocument> {
  return chatDocumentRef(chatId).collection("messages").withConverter(messageConverter);
}

export function messageDocumentRef(
  chatId: string,
  messageId: string
): DocumentReference<MessageDocument> {
  return messagesCollectionRef(chatId).doc(documentId(messageId, "messageId"));
}

export function readReceiptsCollectionRef(
  chatId: string,
  messageId: string
): CollectionReference<ReadReceiptDocument> {
  return messageDocumentRef(chatId, messageId)
    .collection("readReceipts")
    .withConverter(readReceiptConverter);
}

export function readReceiptDocumentRef(
  chatId: string,
  messageId: string,
  userId: string
): DocumentReference<ReadReceiptDocument> {
  return readReceiptsCollectionRef(chatId, messageId).doc(documentId(userId, "userId"));
}

export function lastSeenCollectionRef(chatId: string): CollectionReference<LastSeenDocument> {
  return chatDocumentRef(chatId).collection("lastSeen").withConverter(lastSeenConverter);
}

export function lastSeenDocumentRef(
  chatId: string,
  userId: string
): DocumentReference<LastSeenDocument> {
  return lastSeenCollectionRef(chatId).doc(documentId(userId, "userId"));
}
