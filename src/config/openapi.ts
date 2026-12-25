export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Chat Backend API",
    version: "1.0.0",
    description:
      "API for health checks, direct chats, and chat messages. Authentication and caller identity are not implemented."
  },
  paths: {
    "/health": {
      get: {
        tags: ["System"],
        summary: "Check API health",
        operationId: "getHealth",
        responses: {
          "200": {
            description: "The API is healthy.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["success", "message", "data"],
                  properties: {
                    success: { type: "boolean", example: true },
                    message: { type: "string", example: "Service is healthy" },
                    data: {
                      type: "object",
                      required: ["status", "timestamp"],
                      properties: {
                        status: { type: "string", enum: ["ok"] },
                        timestamp: { type: "string", format: "date-time" }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    },
    "/user/{userId}/chats": {
      get: {
        tags: ["Chats"],
        summary: "List a user's chats and members",
        operationId: "listUserChats",
        parameters: [
          {
            name: "userId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" }
          }
        ],
        responses: {
          "200": {
            description: "The user's chats and all member IDs, or an empty array.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/UserChatsSuccess" },
                example: {
                  success: true,
                  message: "User chats retrieved",
                  data: {
                    chats: [
                      {
                        chatId: "00000000-0000-4000-8000-000000000010",
                        memberIds: [
                          "00000000-0000-4000-8000-000000000001",
                          "00000000-0000-4000-8000-000000000002"
                        ]
                      }
                    ]
                  }
                }
              }
            }
          },
          "400": {
            description: "Invalid user UUID.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "404": {
            description: "The user does not exist in MySQL.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "500": {
            description: "Unexpected internal error.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          }
        }
      }
    },
    "/chat/create": {
      post: {
        tags: ["Chats"],
        summary: "Create or get a direct chat",
        operationId: "createOrGetDirectChat",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/CreateDirectChatRequest" },
              example: {
                userAId: "00000000-0000-4000-8000-000000000001",
                userBId: "00000000-0000-4000-8000-000000000002"
              }
            }
          }
        },
        responses: {
          "200": {
            description: "The direct chat already existed.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/DirectChatSuccess" }
              }
            }
          },
          "201": {
            description: "A new direct chat was created.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/DirectChatSuccess" }
              }
            }
          },
          "400": {
            description: "Invalid UUIDs, missing fields, or identical user IDs.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "404": {
            description: "One or both users do not exist.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "500": {
            description: "Unexpected internal error.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          }
        }
      }
    },
    "/chat/{chatId}/message/send": {
      post: {
        tags: ["Messages"],
        summary: "Send a message to a chat",
        description:
          "senderId is supplied by the caller and checked for chat membership; it is not an authenticated identity.",
        operationId: "sendMessage",
        parameters: [
          {
            name: "chatId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" }
          }
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/SendMessageRequest" },
              example: { senderId: "00000000-0000-4000-8000-000000000001", text: "Hello Bob!" }
            }
          }
        },
        responses: {
          "201": {
            description: "The message was stored in Firestore.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SendMessageSuccess" }
              }
            }
          },
          "400": {
            description: "Invalid chatId, senderId, or text.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "403": {
            description: "The sender is not a member of the chat.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "404": {
            description: "The chat or sender does not exist.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "500": {
            description: "Unexpected internal error.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "503": {
            description: "Firestore is temporarily unavailable.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          }
        }
      }
    },
    "/chat/{chatId}/messages": {
      get: {
        tags: ["Messages"],
        summary: "Get the latest messages in a chat",
        description:
          "Returns up to the latest 100 messages in chronological order. Authentication and caller identity are not implemented for this API.",
        operationId: "getChatMessages",
        parameters: [
          {
            name: "chatId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" }
          },
          {
            name: "limit",
            in: "query",
            required: false,
            schema: { type: "integer", minimum: 1, maximum: 100, default: 50 }
          }
        ],
        responses: {
          "200": {
            description: "The selected messages, ordered oldest to newest.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GetMessagesSuccess" },
                example: {
                  success: true,
                  message: "Messages retrieved",
                  data: {
                    messages: [
                      {
                        messageId: "message-document-id",
                        chatId: "00000000-0000-4000-8000-000000000010",
                        senderId: "00000000-0000-4000-8000-000000000001",
                        text: "Hello Bob!",
                        createdAt: "2026-12-25T12:34:56.123456789Z"
                      }
                    ]
                  }
                }
              }
            }
          },
          "400": {
            description: "Invalid chat UUID or limit.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "404": {
            description: "The chat does not exist in MySQL.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "500": {
            description: "Unexpected internal error.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "503": {
            description: "Firestore is temporarily unavailable.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          }
        }
      }
    },
    "/chat/{chatId}/message/{messageId}/read": {
      post: {
        tags: ["Messages"],
        summary: "Mark a chat message as read",
        description:
          "Checks the supplied user for chat membership. Authentication and caller identity are not implemented for this API.",
        operationId: "markMessageRead",
        parameters: [
          {
            name: "chatId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" }
          },
          {
            name: "messageId",
            in: "path",
            required: true,
            schema: {
              type: "string",
              minLength: 1,
              description: "Firestore document ID, at most 1500 UTF-8 bytes."
            }
          }
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/MarkMessageReadRequest" },
              example: { userId: "00000000-0000-4000-8000-000000000001" }
            }
          }
        },
        responses: {
          "200": {
            description: "The message is marked read. Repeated calls preserve the original readAt.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/MarkMessageReadSuccess" }
              }
            }
          },
          "400": {
            description: "Invalid chatId, messageId, or userId.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "403": {
            description: "The user is not a member of the chat.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "404": {
            description: "The chat, user, or message does not exist.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "500": {
            description: "Unexpected internal error.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "503": {
            description: "Firestore is temporarily unavailable.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          }
        }
      }
    },
    "/chat/{chatId}/lastseen": {
      post: {
        tags: ["Messages"],
        summary: "Update a user's last seen message",
        description:
          "The supplied user must be a member of the chat. A Firestore transaction prevents an older message from replacing a newer last-seen position. Authentication and caller identity are not implemented.",
        operationId: "updateLastSeenMessage",
        parameters: [
          {
            name: "chatId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" }
          }
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdateLastSeenRequest" },
              example: {
                userId: "00000000-0000-4000-8000-000000000001",
                messageId: "message-document-id"
              }
            }
          }
        },
        responses: {
          "200": {
            description: "The last-seen record is updated if this message is newer.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/UpdateLastSeenSuccess" }
              }
            }
          },
          "400": {
            description: "Invalid chatId, userId, or messageId.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "403": {
            description: "The user is not a member of the chat.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "404": {
            description: "The chat, user, or message does not exist.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "500": {
            description: "Unexpected internal error.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          },
          "503": {
            description: "Firestore is temporarily unavailable.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ApiFailure" }
              }
            }
          }
        }
      }
    }
  },
  components: {
    schemas: {
      CreateDirectChatRequest: {
        type: "object",
        additionalProperties: false,
        required: ["userAId", "userBId"],
        properties: {
          userAId: { type: "string", format: "uuid" },
          userBId: { type: "string", format: "uuid" }
        }
      },
      DirectChatSuccess: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", enum: [true] },
          message: { type: "string", example: "Direct chat created" },
          data: {
            type: "object",
            required: ["chatId"],
            properties: { chatId: { type: "string", format: "uuid" } }
          }
        }
      },
      ApiFailure: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", enum: [false] },
          message: { type: "string" },
          data: { type: "object", nullable: true, example: null }
        }
      },
      SendMessageRequest: {
        type: "object",
        additionalProperties: false,
        required: ["senderId", "text"],
        properties: {
          senderId: { type: "string", format: "uuid" },
          text: { type: "string", minLength: 1, maxLength: 5000 }
        }
      },
      SendMessageSuccess: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", enum: [true] },
          message: { type: "string", example: "Message sent" },
          data: {
            type: "object",
            required: ["messageId", "chatId", "senderId", "text", "createdAt"],
            properties: {
              messageId: { type: "string" },
              chatId: { type: "string", format: "uuid" },
              senderId: { type: "string", format: "uuid" },
              text: { type: "string", maxLength: 5000 },
              createdAt: { type: "string", format: "date-time" }
            }
          }
        }
      },
      GetMessagesSuccess: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", enum: [true] },
          message: { type: "string", example: "Messages retrieved" },
          data: {
            type: "object",
            required: ["messages"],
            properties: {
              messages: {
                type: "array",
                items: { $ref: "#/components/schemas/Message" }
              }
            }
          }
        }
      },
      Message: {
        type: "object",
        required: ["messageId", "chatId", "senderId", "text", "createdAt"],
        properties: {
          messageId: { type: "string" },
          chatId: { type: "string", format: "uuid" },
          senderId: { type: "string", format: "uuid" },
          text: { type: "string" },
          createdAt: { type: "string", format: "date-time" }
        }
      },
      MarkMessageReadRequest: {
        type: "object",
        additionalProperties: false,
        required: ["userId"],
        properties: { userId: { type: "string", format: "uuid" } }
      },
      MarkMessageReadSuccess: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", enum: [true] },
          message: { type: "string", example: "Message marked as read" },
          data: {
            type: "object",
            required: ["chatId", "messageId", "userId", "readAt"],
            properties: {
              chatId: { type: "string", format: "uuid" },
              messageId: { type: "string" },
              userId: { type: "string", format: "uuid" },
              readAt: { type: "string", format: "date-time" }
            }
          }
        }
      },
      UpdateLastSeenRequest: {
        type: "object",
        additionalProperties: false,
        required: ["userId", "messageId"],
        properties: {
          userId: { type: "string", format: "uuid" },
          messageId: { type: "string", minLength: 1 }
        }
      },
      UpdateLastSeenSuccess: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", enum: [true] },
          message: { type: "string", example: "Last seen updated" },
          data: {
            type: "object",
            required: ["chatId", "userId", "messageId", "messageCreatedAt", "updatedAt"],
            properties: {
              chatId: { type: "string", format: "uuid" },
              userId: { type: "string", format: "uuid" },
              messageId: { type: "string" },
              messageCreatedAt: { type: "string", format: "date-time" },
              updatedAt: { type: "string", format: "date-time" }
            }
          }
        }
      },
      UserChatsSuccess: {
        type: "object",
        required: ["success", "message", "data"],
        properties: {
          success: { type: "boolean", enum: [true] },
          message: { type: "string", example: "User chats retrieved" },
          data: {
            type: "object",
            required: ["chats"],
            properties: {
              chats: {
                type: "array",
                items: { $ref: "#/components/schemas/UserChat" }
              }
            }
          }
        }
      },
      UserChat: {
        type: "object",
        required: ["chatId", "memberIds"],
        properties: {
          chatId: { type: "string", format: "uuid" },
          memberIds: {
            type: "array",
            items: { type: "string", format: "uuid" },
            uniqueItems: true
          }
        }
      }
    }
  }
};
