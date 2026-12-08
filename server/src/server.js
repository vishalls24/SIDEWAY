import dns from "node:dns";
import { createServer } from "node:http";
import { Server } from "socket.io";

dns.setServers(["8.8.8.8", "8.8.4.4"]);

await import("dotenv/config");

const { default: app } = await import("./app.js");
const { default: connectDB } = await import("./config/db.js");
const { initializeSocket } = await import("./sockets/index.js");

const PORT = process.env.PORT || 5000;

const httpServer = createServer(app);

const allowedOrigins = [
  "http://localhost:5173",
  process.env.FRONTEND_URL,
].filter(Boolean);

const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins,
    credentials: true,
  },
});

// Make Socket.IO accessible to Express controllers.
app.set("io", io);

initializeSocket(io);

const startServer = async () => {
  try {
    await connectDB();

    httpServer.listen(PORT, () => {
      console.log(`SIDEWAY server running on port ${PORT}`);
      console.log("SIDEWAY Socket.IO is ready");
    });
  } catch (error) {
    console.error("Server startup error:", error);
    process.exit(1);
  }
};

startServer();
