# Chat Backend

Phase 9 foundation for the chat backend. The HTTP API exposes `GET /health`, Swagger UI at `/docs`, `POST /chat/create`, `POST /chat/:chatId/message/send`, `GET /chat/:chatId/messages`, `POST /chat/:chatId/message/:messageId/read`, `POST /chat/:chatId/lastseen`, and `GET /user/:userId/chats`. MySQL stores users, chats, and chat memberships. Firestore stores messages, read receipts, and each user's last-seen message.

## Requirements

- Node.js 22.18 or newer in the Node 22 line
- npm
- Docker Desktop with Docker Compose, or a separate MySQL 8 server
- Java JDK 25 or newer when running the current Firestore emulator

## Local setup

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm install
npm run prisma:generate
docker compose up -d --wait mysql
npm run prisma:migrate
npm run prisma:seed
npm run dev
```

The MySQL container is published only on `127.0.0.1:3307` and stores data in the persistent `mysql_data` volume. The Compose health check must pass before migration commands run. The values in `.env.example` are local placeholders; replace them in `.env` and keep `DATABASE_URL` aligned with `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE`. URL-encode special characters in database URL credentials.

The API listens on `http://localhost:3000` by default. Check `http://localhost:3000/health` or open `http://localhost:3000/docs` for Swagger UI.

## Create or get a direct chat

`POST /chat/create` accepts two existing user UUIDs. The first request creates one direct chat and its two memberships in a MySQL transaction and returns `201`. Repeated requests, including reversed user order, return the same chat ID with `200`.

The seed command creates these demo users:

```text
Alice:   00000000-0000-4000-8000-000000000001
Bob:     00000000-0000-4000-8000-000000000002
Charlie: 00000000-0000-4000-8000-000000000003
```

Example using Alice and Bob:

```powershell
curl.exe -X POST http://localhost:3000/chat/create `
  -H "Content-Type: application/json" `
  --data-raw '{"userAId":"00000000-0000-4000-8000-000000000001","userBId":"00000000-0000-4000-8000-000000000002"}'
```

Success responses use the shared API envelope:

```json
{
  "success": true,
  "message": "Direct chat created",
  "data": { "chatId": "<chat UUID>" }
}
```

Invalid or identical IDs return `400`; missing users return `404`. Swagger documents the request and all response statuses at `/docs`.

## Send a message

`POST /chat/:chatId/message/send` accepts a chat UUID in the path and `senderId` plus `text` in the JSON body. The sender and chat must exist in MySQL, and the sender must be a member. Message text must contain a non-whitespace character and be at most 5000 Unicode characters. The original text, including Unicode and line breaks, is stored in Firestore at `chats/{chatId}/messages/{messageId}` with a server timestamp.

The caller supplies `senderId`; membership is checked, but it is not an authenticated identity. Add authentication before exposing this endpoint to untrusted clients.

Create or retrieve the Alice and Bob chat using the previous example, then pass its returned `data.chatId`:

```powershell
$chat = Invoke-RestMethod -Method Post -Uri http://localhost:3000/chat/create `
  -ContentType "application/json" `
  -Body '{"userAId":"00000000-0000-4000-8000-000000000001","userBId":"00000000-0000-4000-8000-000000000002"}'

curl.exe -X POST "http://localhost:3000/chat/$($chat.data.chatId)/message/send" `
  -H "Content-Type: application/json" `
  --data-raw '{"senderId":"00000000-0000-4000-8000-000000000001","text":"Hello Bob! 👋"}'
```

Success uses the shared response envelope and returns the Firestore message ID and full nanosecond timestamp serialized as an ISO 8601 string:

```json
{
  "success": true,
  "message": "Message sent",
  "data": {
    "messageId": "<Firestore document ID>",
    "chatId": "<chat UUID>",
    "senderId": "00000000-0000-4000-8000-000000000001",
    "text": "Hello Bob! 👋",
    "createdAt": "2026-12-25T12:34:56.123456789Z"
  }
}
```

Invalid input returns `400`, a non-member returns `403`, a missing chat or sender returns `404`, and temporary Firebase service errors return `503`. Firestore writes are not automatically retried by the API.

## Get messages

`GET /chat/:chatId/messages?limit=50` returns the latest messages for a MySQL chat, with the selected page ordered oldest to newest. `limit` is optional, defaults to `50`, and must be an integer from `1` through `100`. Message records are read from Firestore and include `messageId`, `chatId`, `senderId`, `text`, and full precision `createdAt`. An empty chat returns `"messages": []`.

Caller authentication and identity are not implemented for this endpoint; the required API has no caller identity.

```powershell
curl.exe "http://localhost:3000/chat/$($chat.data.chatId)/messages?limit=50"
```

The success response uses the shared envelope:

```json
{
  "success": true,
  "message": "Messages retrieved",
  "data": {
    "messages": [
      {
        "messageId": "<Firestore document ID>",
        "chatId": "<chat UUID>",
        "senderId": "00000000-0000-4000-8000-000000000001",
        "text": "Hello Bob!",
        "createdAt": "2026-12-25T12:34:56.123456789Z"
      }
    ]
  }
}
```

Invalid UUIDs or limits return `400`; a chat missing from MySQL returns `404`.

## Mark a message read

`POST /chat/:chatId/message/:messageId/read` accepts `{ "userId": "<UUID>" }`. The API verifies that the chat, user, and membership exist in MySQL, then verifies the message in Firestore. It stores the receipt at `chats/{chatId}/messages/{messageId}/readReceipts/{userId}` with a server-generated `readAt`. Repeated requests preserve the first `readAt` and return `200`.

Authentication and caller identity are not implemented; `userId` is supplied by the caller and membership is checked.

```powershell
$messageId = "<Firestore message ID from the send response>"
curl.exe -X POST "http://localhost:3000/chat/$($chat.data.chatId)/message/$messageId/read" `
  -H "Content-Type: application/json" `
  --data-raw '{"userId":"00000000-0000-4000-8000-000000000001"}'
```

Invalid input returns `400`, a non-member returns `403`, and a missing chat, user, or message returns `404`.

## List a user's chats

`GET /user/:userId/chats` validates the user UUID and loads all chats connected to that user's MySQL memberships, including every member UUID for each chat. It uses a single Prisma relation query; no Firestore read is made. Existing users with no chats receive an empty array. Invalid UUIDs return `400`; a user missing from MySQL returns `404`.

```powershell
curl.exe "http://localhost:3000/user/00000000-0000-4000-8000-000000000001/chats"
```

The response uses the shared API envelope:

```json
{
  "success": true,
  "message": "User chats retrieved",
  "data": {
    "chats": [
      {
        "chatId": "00000000-0000-4000-8000-000000000010",
        "memberIds": [
          "00000000-0000-4000-8000-000000000001",
          "00000000-0000-4000-8000-000000000002"
        ]
      }
    ]
  }
}
```

## Update last seen

`POST /chat/:chatId/lastseen` accepts a member's UUID and a Firestore message ID. The API checks the chat, user, and membership in MySQL, then verifies the message exists in that Firestore chat. It updates `chats/{chatId}/lastSeen/{userId}` with `userId`, `messageId`, the message's `messageCreatedAt`, and server-generated `updatedAt`.

The Firestore transaction compares message timestamp first and document ID second. Older positions do not overwrite newer ones, and repeating the same message leaves `updatedAt` unchanged. Authentication and caller identity are not implemented; `userId` is supplied by the caller and membership is checked.

```powershell
curl.exe -X POST "http://localhost:3000/chat/$($chat.data.chatId)/lastseen" `
  -H "Content-Type: application/json" `
  --data-raw '{"userId":"00000000-0000-4000-8000-000000000001","messageId":"<Firestore message ID>"}'
```

Invalid input returns `400`, a non-member returns `403`, and a missing chat, user, or message returns `404`.

## Firestore emulator

The sample `.env.example` points to a local Firestore emulator using the non-production project ID `demo-chat-backend`. Install the Firebase CLI once and start the emulator:

```powershell
npm install --global firebase-tools
npm run firebase:emulators
```

Keep that terminal running. In a second terminal, verify Firestore access with isolated temporary documents that the command deletes after the check:

```powershell
npm run build
npm run firestore:verify
```

The emulator listens on `127.0.0.1:8080`. Current Firebase documentation requires JDK 25 or newer for the Firestore emulator: [Firestore emulator setup](https://firebase.google.com/docs/emulator-suite/connect_firestore).

For a development Firebase project, set `FIREBASE_PROJECT_ID` to that project, remove `FIRESTORE_EMULATOR_HOST`, configure Application Default Credentials, then explicitly set `FIRESTORE_ALLOW_CLOUD_CONNECTIVITY_CHECK=true` before running `npm run firestore:verify`. The check refuses production mode and only creates random, temporary documents it owns.

## Firestore data

```text
chats/{chatId}/messages/{messageId}
  senderId, text, createdAt
chats/{chatId}/messages/{messageId}/readReceipts/{userId}
  userId, readAt
chats/{chatId}/lastSeen/{userId}
  userId, messageId, messageCreatedAt, updatedAt
```

Writes use Firestore server timestamps. Message queries sort by the full Firestore timestamp and then document ID for deterministic ties. `firestore.rules` denies all direct client reads and writes; the Admin SDK uses server credentials and bypasses those client rules.

## Database commands

```text
npm run prisma:generate       Generate Prisma Client
npm run prisma:migrate        Apply migrations in development
npm run prisma:migrate:deploy Apply committed migrations
npm run prisma:seed           Seed three predictable demo users (safe to rerun)
npm run prisma:studio         Open Prisma Studio
npm run firebase:emulators    Start the Firestore emulator
npm run firestore:verify      Verify Firestore and clean up probe documents
docker compose down           Stop MySQL and preserve its volume
```

Do not use `docker compose down -v` unless you intend to delete the local database volume.

## Commands

```text
npm run dev          Start the TypeScript server with watch mode
npm run build        Compile src/ into dist/
npm start            Start the compiled server
npm run lint         Run ESLint
npm run format:check Check formatting with Prettier
npm run typecheck    Type-check source and tests
npm test             Run Jest tests
```

## Structure

```text
src/
  config/       Environment, logger, OpenAPI, Prisma, and Firebase Admin setup
  controllers/  HTTP request handlers
  errors/       Application error types
  firestore/    Typed Firestore document and collection references
  middleware/   Shared Express middleware
  models/       Strict Firestore document types
  repositories/ Firestore persistence adapter
  routes/       Route registration
  services/     Application use cases
  utils/        Shared response helpers, direct chat keys, and timestamp serialization
  validators/   Request validation schemas
  app.ts        Express application composition
  server.ts     HTTP server startup and shutdown
tests/          Jest and Supertest coverage
prisma/         MySQL schema, migrations, and idempotent seed
firestore.rules Firestore client access rules (deny by default)
```

## Environment

Copy `.env.example` to `.env` and adjust values as needed. `FIREBASE_PROJECT_ID` identifies the Firebase project. `FIRESTORE_EMULATOR_HOST` directs local use to the emulator; tests always force `127.0.0.1:8080` and a test project ID. `GOOGLE_APPLICATION_CREDENTIALS` is optional and can point to an absolute JSON file outside this repository; Firebase Admin uses Application Default Credentials and the repository ignores common service-account JSON names. Environment variables are parsed and validated at startup. Logs omit request bodies, headers, credentials, and raw exception messages.
#   c h a t - b a c k e n d - m a c h i n e - t e s t  
 