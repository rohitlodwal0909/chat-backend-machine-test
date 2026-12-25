const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const { Timestamp } = require("firebase-admin/firestore");
const { env } = require("./dist/config/env");
const { prisma } = require("./dist/config/prisma");
const { closeFirebaseAdmin, initializeFirebaseAdmin } = require("./dist/config/firebase");
const {
  lastSeenDocumentRef,
  messageDocumentRef,
  messagesCollectionRef,
  readReceiptDocumentRef
} = require("./dist/firestore/references");
const { generateDirectKey } = require("./dist/utils/direct-chat-key");

function object(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Unexpected API response structure");
  }
  return value;
}

function ensure(condition, stage) {
  if (!condition) throw new Error(`Smoke assertion failed: ${stage}`);
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (typeof address !== "object" || address === null) throw new Error("No local port");
  const port = address.port;
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return port;
}

async function waitForHealth(baseUrl, child) {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error("API process exited during startup");
    try {
      if ((await fetch(`${baseUrl}/health`)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("API health check timed out");
}

async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 5000))
  ]);
  if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
}

async function post(baseUrl, path, body) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

async function responseBody(response, expectedStatus) {
  const body = object(await response.json());
  ensure(response.status === expectedStatus && body.success === true, `HTTP ${expectedStatus}`);
  return object(body.data);
}

async function main() {
  let stage = "configuration-guard";
  let child;
  let chatId;
  let messageId;
  let fireStoreCleanupPassed = true;
  let mysqlCleanupPassed = true;
  const userAId = randomUUID();
  const userBId = randomUUID();
  const directKey = generateDirectKey(userAId, userBId);
  const marker = `github-smoke-${randomUUID()}`;
  const completed = [];

  try {
    ensure(
      env.nodeEnv === "development" &&
        !env.firestoreEmulatorHost &&
        env.firestoreAllowCloudConnectivityCheck &&
        env.firebaseProjectId === "chat-backend-machine-test",
      "development Firestore guard"
    );
    initializeFirebaseAdmin();

    stage = "mysql-fixture-create";
    await prisma.user.createMany({
      data: [
        { id: userAId, name: "GitHub smoke user A", email: `${userAId}@github-smoke.test` },
        { id: userBId, name: "GitHub smoke user B", email: `${userBId}@github-smoke.test` }
      ]
    });

    stage = "http-server-start";
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, ["dist/server.js"], {
      cwd: process.cwd(),
      env: { ...process.env, PORT: String(port) },
      stdio: "ignore"
    });
    await waitForHealth(baseUrl, child);

    stage = "POST chat-create";
    const createResponse = await post(baseUrl, "/chat/create", { userAId, userBId });
    const chatData = await responseBody(createResponse, 201);
    ensure(typeof chatData.chatId === "string", stage);
    chatId = chatData.chatId;
    completed.push("POST /chat/create");

    stage = "GET user-chats";
    const userChatsResponse = await fetch(`${baseUrl}/user/${userAId}/chats`);
    const userChatsData = await responseBody(userChatsResponse, 200);
    ensure(
      Array.isArray(userChatsData.chats) &&
        userChatsData.chats.some(
          (chat) => chat.chatId === chatId && chat.memberIds.includes(userBId)
        ),
      stage
    );
    completed.push("GET /user/:userId/chats");

    stage = "POST message-send";
    const sendResponse = await post(baseUrl, `/chat/${chatId}/message/send`, {
      senderId: userAId,
      text: marker
    });
    const sentMessage = await responseBody(sendResponse, 201);
    ensure(typeof sentMessage.messageId === "string", stage);
    messageId = sentMessage.messageId;
    completed.push("POST /chat/:chatId/message/send");

    stage = "GET messages";
    const listResponse = await fetch(`${baseUrl}/chat/${chatId}/messages?limit=50`);
    const listData = await responseBody(listResponse, 200);
    ensure(
      Array.isArray(listData.messages) &&
        listData.messages.some((entry) => entry.messageId === messageId && entry.text === marker),
      stage
    );
    completed.push("GET /chat/:chatId/messages");

    stage = "POST mark-read";
    const readPath = `/chat/${chatId}/message/${messageId}/read`;
    const readData = await responseBody(await post(baseUrl, readPath, { userId: userAId }), 200);
    const repeatedReadData = await responseBody(
      await post(baseUrl, readPath, { userId: userAId }),
      200
    );
    ensure(readData.readAt === repeatedReadData.readAt, stage);
    completed.push("POST /chat/:chatId/message/:messageId/read");

    stage = "POST update-lastseen";
    const lastSeenPath = `/chat/${chatId}/lastseen`;
    const lastSeenData = await responseBody(
      await post(baseUrl, lastSeenPath, { userId: userAId, messageId }),
      200
    );
    const repeatedLastSeenData = await responseBody(
      await post(baseUrl, lastSeenPath, { userId: userAId, messageId }),
      200
    );
    ensure(
      lastSeenData.messageId === messageId &&
        lastSeenData.updatedAt === repeatedLastSeenData.updatedAt,
      stage
    );
    completed.push("POST /chat/:chatId/lastseen");

    stage = "firestore-record-verification";
    const messageSnapshot = await messageDocumentRef(chatId, messageId).get();
    const receiptSnapshot = await readReceiptDocumentRef(chatId, messageId, userAId).get();
    const lastSeenSnapshot = await lastSeenDocumentRef(chatId, userAId).get();
    const message = messageSnapshot.data();
    const receipt = receiptSnapshot.data();
    const lastSeen = lastSeenSnapshot.data();
    ensure(
      message?.text === marker && message.createdAt instanceof Timestamp &&
        receipt?.userId === userAId && receipt.readAt instanceof Timestamp &&
        lastSeen?.userId === userAId && lastSeen.messageId === messageId &&
        lastSeen.messageCreatedAt instanceof Timestamp && lastSeen.updatedAt instanceof Timestamp,
      stage
    );
  } catch (error) {
    process.exitCode = 1;
    process.stderr.write(
      JSON.stringify({ status: "failed", stage, errorName: error instanceof Error ? error.name : "UnknownError" }) + "\n"
    );
  } finally {
    await stopChild(child);
    if (!chatId) {
      const createdChat = await prisma.chat.findUnique({
        where: { directKey },
        select: { id: true }
      }).catch(() => null);
      chatId = createdChat?.id;
    }

    if (chatId) {
      try {
        const messageIds = new Set();
        if (messageId) messageIds.add(messageId);
        const documents = await messagesCollectionRef(chatId).get();
        for (const document of documents.docs) {
          const data = document.data();
          if (data.senderId === userAId && data.text === marker) messageIds.add(document.id);
        }
        for (const id of messageIds) {
          await readReceiptDocumentRef(chatId, id, userAId).delete();
          await messageDocumentRef(chatId, id).delete();
        }
        await lastSeenDocumentRef(chatId, userAId).delete();
        for (const id of messageIds) {
          ensure(!(await messageDocumentRef(chatId, id).get()).exists, "message cleanup");
          ensure(!(await readReceiptDocumentRef(chatId, id, userAId).get()).exists, "receipt cleanup");
        }
        ensure(!(await lastSeenDocumentRef(chatId, userAId).get()).exists, "last-seen cleanup");
      } catch {
        fireStoreCleanupPassed = false;
      }
    }

    try {
      const createdChat = await prisma.chat.findUnique({
        where: { directKey },
        select: { id: true }
      });
      const chatIds = Array.from(new Set([chatId, createdChat?.id].filter((id) => typeof id === "string")));
      if (chatIds.length > 0) {
        await prisma.chatMember.deleteMany({ where: { chatId: { in: chatIds } } });
        await prisma.chat.deleteMany({ where: { id: { in: chatIds } } });
      }
      await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
      mysqlCleanupPassed =
        (await prisma.user.count({ where: { id: { in: [userAId, userBId] } } })) === 0 &&
        (await prisma.chat.count({ where: { directKey } })) === 0;
    } catch {
      mysqlCleanupPassed = false;
    }

    await prisma.$disconnect();
    await closeFirebaseAdmin().catch(() => {
      fireStoreCleanupPassed = false;
    });
    process.stdout.write(
      JSON.stringify({
        status: process.exitCode === 1 ? "failed" : "passed",
        projectId: env.firebaseProjectId,
        apiCount: completed.length,
        completed,
        firestoreCleanupPassed: fireStoreCleanupPassed,
        mysqlCleanupPassed
      }) + "\n"
    );
    if (!fireStoreCleanupPassed || !mysqlCleanupPassed) process.exitCode = 1;
  }
}

main().catch(() => {
  process.exitCode = 1;
  process.stderr.write(JSON.stringify({ status: "failed", stage: "smoke-startup", errorName: "Error" }) + "\n");
});
