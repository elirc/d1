import { createServer } from "http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import { registerBoardSocket, startPresencePurgeLoop, roomName } from "./src/lib/socket/actions";
import { dispatchOutboxEvents } from "./src/lib/outbox/dispatcher";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT ?? process.env.SOCKET_PORT ?? "3000");

const app = next({ dev });
const handler = app.getRequestHandler();

async function start() {
  await app.prepare();

  const httpServer = createServer((req, res) => {
    handler(req, res);
  });

  const io = new SocketIOServer(httpServer, {
    path: "/api/socket.io",
    transports: ["websocket", "polling"],
    cors: { origin: "*" }
  });

  if (process.env.REDIS_URL) {
    const publisher = new Redis(process.env.REDIS_URL);
    const subscriber = publisher.duplicate();
    io.adapter(createAdapter(publisher, subscriber));
  }

  io.on("connection", (socket) => {
    registerBoardSocket(socket);
  });

  startPresencePurgeLoop(io);

  setInterval(() => {
    void dispatchOutboxEvents();
  }, Number(process.env.OUTBOX_DISPATCH_INTERVAL_MS ?? 5_000));

  await new Promise<void>((resolve, reject) => {
    httpServer
      .once("error", (error) => reject(error))
      .listen(port, () => resolve());
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
