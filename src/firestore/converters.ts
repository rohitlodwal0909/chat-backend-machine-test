import {
  Timestamp,
  type DocumentData,
  type FirestoreDataConverter,
  type PartialWithFieldValue,
  type QueryDocumentSnapshot,
  type SetOptions,
  type WithFieldValue
} from "firebase-admin/firestore";
import type { LastSeenDocument, MessageDocument, ReadReceiptDocument } from "../models/firestore";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new TypeError("Firestore document data must be an object");
  }

  return value;
}

function requireString(value: unknown, fieldName: string): string {
  if (typeof value !== "string") {
    throw new TypeError(`Firestore field ${fieldName} must be a string`);
  }

  return value;
}

function requireTimestamp(value: unknown, fieldName: string): Timestamp {
  if (!(value instanceof Timestamp)) {
    throw new TypeError(`Firestore field ${fieldName} must be a Timestamp`);
  }

  return value;
}

class StrictFirestoreConverter<
  Model extends DocumentData
> implements FirestoreDataConverter<Model> {
  public constructor(private readonly parse: (value: unknown) => Model) {}

  public toFirestore(modelObject: WithFieldValue<Model>): WithFieldValue<Model>;
  public toFirestore(
    modelObject: PartialWithFieldValue<Model>,
    options: SetOptions
  ): PartialWithFieldValue<Model>;
  public toFirestore(
    modelObject: WithFieldValue<Model> | PartialWithFieldValue<Model>,
    _options?: SetOptions
  ): WithFieldValue<Model> | PartialWithFieldValue<Model> {
    return modelObject;
  }

  public fromFirestore(snapshot: QueryDocumentSnapshot): Model {
    return this.parse(snapshot.data());
  }
}

export const messageConverter = new StrictFirestoreConverter<MessageDocument>((value) => {
  const data = requireRecord(value);
  return {
    senderId: requireString(data["senderId"], "senderId"),
    text: requireString(data["text"], "text"),
    createdAt: requireTimestamp(data["createdAt"], "createdAt")
  };
});

export const readReceiptConverter = new StrictFirestoreConverter<ReadReceiptDocument>((value) => {
  const data = requireRecord(value);
  return {
    userId: requireString(data["userId"], "userId"),
    readAt: requireTimestamp(data["readAt"], "readAt")
  };
});

export const lastSeenConverter = new StrictFirestoreConverter<LastSeenDocument>((value) => {
  const data = requireRecord(value);
  return {
    userId: requireString(data["userId"], "userId"),
    messageId: requireString(data["messageId"], "messageId"),
    messageCreatedAt: requireTimestamp(data["messageCreatedAt"], "messageCreatedAt"),
    updatedAt: requireTimestamp(data["updatedAt"], "updatedAt")
  };
});
