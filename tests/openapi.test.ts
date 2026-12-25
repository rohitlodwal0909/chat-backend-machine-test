import request from "supertest";
import { createApp } from "../src/app";
import { openApiDocument } from "../src/config/openapi";

describe("Swagger direct chat documentation", () => {
  it("registers the request and response schemas for POST /chat/create", async () => {
    const response = await request(createApp()).get("/docs/");

    expect(response.status).toBe(200);
    expect(response.text).toContain("swagger-ui");
    expect(openApiDocument.paths["/chat/create"]).toBeDefined();
    expect(openApiDocument.components.schemas.CreateDirectChatRequest.required).toEqual([
      "userAId",
      "userBId"
    ]);
    expect(openApiDocument.paths["/chat/create"].post.responses["201"]).toBeDefined();
    expect(openApiDocument.paths["/chat/create"].post.responses["404"]).toBeDefined();
  });

  it("documents the send message path, validation, success, and error responses", () => {
    const operation = openApiDocument.paths["/chat/{chatId}/message/send"].post;

    expect(operation.parameters).toContainEqual(
      expect.objectContaining({ name: "chatId", in: "path", required: true })
    );
    expect(operation.requestBody.required).toBe(true);
    expect(operation.responses["201"]).toBeDefined();
    expect(operation.responses["400"]).toBeDefined();
    expect(operation.responses["403"]).toBeDefined();
    expect(operation.responses["404"]).toBeDefined();
    expect(operation.responses["503"]).toBeDefined();
    expect(openApiDocument.components.schemas.SendMessageRequest.required).toEqual([
      "senderId",
      "text"
    ]);
    expect(operation.description).toContain("not an authenticated identity");
  });

  it("documents GET /chat/{chatId}/messages and its bounded default limit", () => {
    const operation = openApiDocument.paths["/chat/{chatId}/messages"].get;

    expect(operation.parameters).toContainEqual(
      expect.objectContaining({ name: "chatId", in: "path", required: true })
    );
    expect(operation.parameters).toContainEqual(
      expect.objectContaining({
        name: "limit",
        in: "query",
        schema: { type: "integer", minimum: 1, maximum: 100, default: 50 }
      })
    );
    expect(operation.responses["200"]).toBeDefined();
    expect(operation.responses["400"]).toBeDefined();
    expect(operation.responses["404"]).toBeDefined();
    expect(openApiDocument.components.schemas.GetMessagesSuccess).toBeDefined();
    expect(operation.description).toContain(
      "Authentication and caller identity are not implemented"
    );
  });

  it("documents Mark Message Read input, response, and membership errors", () => {
    const operation = openApiDocument.paths["/chat/{chatId}/message/{messageId}/read"].post;

    expect(operation.parameters).toContainEqual(
      expect.objectContaining({ name: "chatId", in: "path", required: true })
    );
    expect(operation.parameters).toContainEqual(
      expect.objectContaining({ name: "messageId", in: "path", required: true })
    );
    expect(operation.requestBody.required).toBe(true);
    expect(operation.responses["200"]).toBeDefined();
    expect(operation.responses["400"]).toBeDefined();
    expect(operation.responses["403"]).toBeDefined();
    expect(operation.responses["404"]).toBeDefined();
    expect(openApiDocument.components.schemas.MarkMessageReadRequest.required).toEqual(["userId"]);
    expect(operation.description).toContain("caller identity are not implemented");
  });

  it("documents POST /chat/{chatId}/lastseen and timestamp ordering", () => {
    const operation = openApiDocument.paths["/chat/{chatId}/lastseen"].post;

    expect(operation.parameters).toContainEqual(
      expect.objectContaining({ name: "chatId", in: "path", required: true })
    );
    expect(operation.requestBody.required).toBe(true);
    expect(operation.responses["200"]).toBeDefined();
    expect(operation.responses["400"]).toBeDefined();
    expect(operation.responses["403"]).toBeDefined();
    expect(operation.responses["404"]).toBeDefined();
    expect(openApiDocument.components.schemas.UpdateLastSeenRequest.required).toEqual([
      "userId",
      "messageId"
    ]);
    expect(operation.description).toContain("prevents an older message");
    expect(operation.description).toContain("caller identity are not implemented");
  });

  it("documents the user chats route and member ID response shape", () => {
    const operation = openApiDocument.paths["/user/{userId}/chats"].get;

    expect(operation.parameters).toContainEqual(
      expect.objectContaining({ name: "userId", in: "path", required: true })
    );
    expect(operation.responses["200"]).toBeDefined();
    expect(operation.responses["400"]).toBeDefined();
    expect(operation.responses["404"]).toBeDefined();
    expect(openApiDocument.components.schemas.UserChatsSuccess).toBeDefined();
    expect(openApiDocument.components.schemas.UserChat.properties.memberIds.uniqueItems).toBe(true);
  });
});
