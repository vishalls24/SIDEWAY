import crypto from "node:crypto";
import { z } from "zod";
import { verifyToken } from "../utils/token.js";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";

const onlineUsers = new Map();
const activeCalls = new Map();
const userActiveCalls = new Map();

const getRoom = (conversationId) => `conversation:${conversationId}`;

const socketMessageSchema = z
  .object({
    conversationId: z.string().regex(/^[a-f\d]{24}$/i),
    content: z.string().trim().min(1).max(5000),
  })
  .strict();

const getCookieToken = (cookieHeader = "") => {
  const tokenCookie = cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("sideway_token="));

  if (!tokenCookie) return null;

  return decodeURIComponent(tokenCookie.slice("sideway_token=".length));
};

export const initializeSocket = (io) => {
  // Authenticate every socket connection using the HTTP-only JWT cookie.
  io.use(async (socket, next) => {
    try {
      const token = getCookieToken(socket.handshake.headers.cookie);

      if (!token) {
        return next(new Error("Authentication required."));
      }

      const decoded = verifyToken(token);

      if (!decoded?.userId) {
        return next(new Error("Invalid authentication token."));
      }

      const user = await User.findById(decoded.userId).select(
        "_id userId username avatarUrl",
      );

      if (!user) {
        return next(new Error("User account not found."));
      }

      socket.data.user = user;
      next();
    } catch {
      next(new Error("Your session is invalid or expired."));
    }
  });

  const emitToUser = (userId, event, data) => {
    const sockets = onlineUsers.get(String(userId));

    if (!sockets) return;

    for (const socketId of sockets) {
      io.to(socketId).emit(event, data);
    }
  };

  const finishCall = (callId, reason = "ended") => {
    const call = activeCalls.get(callId);

    if (!call) return;

    activeCalls.delete(callId);
    userActiveCalls.delete(call.callerId);
    userActiveCalls.delete(call.recipientId);

    emitToUser(call.callerId, "call:ended", {
      callId,
      reason,
    });

    emitToUser(call.recipientId, "call:ended", {
      callId,
      reason,
    });
  };

  io.on("connection", (socket) => {
    const user = socket.data.user;
    const userKey = String(user._id);

    // Start a voice call.
    socket.on("call:start", async (payload, acknowledge) => {
      const ack = typeof acknowledge === "function" ? acknowledge : () => {};

      try {
        const { conversationId, offer } = payload || {};

        if (
          typeof conversationId !== "string" ||
          !/^[a-f\d]{24}$/i.test(conversationId) ||
          !offer ||
          typeof offer !== "object" ||
          typeof offer.type !== "string" ||
          typeof offer.sdp !== "string"
        ) {
          return ack({
            success: false,
            message: "Invalid call data.",
          });
        }

        if (userActiveCalls.has(userKey)) {
          return ack({
            success: false,
            message: "You are already in a call.",
          });
        }

        const conversation = await Conversation.findOne({
          _id: conversationId,
          participants: user._id,
        }).populate("participants", "userId username avatarUrl");

        if (!conversation || conversation.participants.length !== 2) {
          return ack({
            success: false,
            message: "Conversation not found.",
          });
        }

        const recipient = conversation.participants.find(
          (participant) => String(participant._id) !== userKey,
        );

        const recipientKey = String(recipient._id);

        if (!onlineUsers.has(recipientKey)) {
          return ack({
            success: false,
            message: "This user is offline.",
          });
        }

        if (userActiveCalls.has(recipientKey)) {
          return ack({
            success: false,
            message: "This user is busy.",
          });
        }

        const callId = crypto.randomUUID();

        const call = {
          callId,
          conversationId,
          callerId: userKey,
          recipientId: recipientKey,
        };

        activeCalls.set(callId, call);
        userActiveCalls.set(userKey, callId);
        userActiveCalls.set(recipientKey, callId);

        emitToUser(recipientKey, "call:incoming", {
          callId,
          conversationId,
          offer,
          caller: {
            userId: user.userId,
            username: user.username,
            avatarUrl: user.avatarUrl,
          },
        });

        ack({
          success: true,
          callId,
          message: "Calling...",
        });
      } catch (error) {
        console.error("Call start error:", error);

        ack({
          success: false,
          message: "Unable to start call.",
        });
      }
    });

    // Accept an incoming call and send the WebRTC answer.
    socket.on("call:accept", (payload, acknowledge) => {
      const ack = typeof acknowledge === "function" ? acknowledge : () => {};

      const { callId, answer } = payload || {};
      const call = activeCalls.get(callId);

      if (
        !call ||
        call.recipientId !== userKey ||
        !answer ||
        typeof answer.sdp !== "string" ||
        answer.type !== "answer"
      ) {
        return ack({
          success: false,
          message: "Invalid or expired call.",
        });
      }

      emitToUser(call.callerId, "call:accepted", {
        callId,
        answer,
      });

      ack({ success: true });
    });

    // Reject an incoming call.
    socket.on("call:reject", (payload) => {
      const { callId } = payload || {};
      const call = activeCalls.get(callId);

      if (!call || call.recipientId !== userKey) return;

      finishCall(callId, "rejected");
    });

    // Relay WebRTC ICE candidates between the two participants.
    socket.on("call:ice-candidate", (payload) => {
      const { callId, candidate } = payload || {};
      const call = activeCalls.get(callId);

      if (
        !call ||
        (call.callerId !== userKey && call.recipientId !== userKey) ||
        !candidate ||
        typeof candidate !== "object"
      ) {
        return;
      }

      const otherUserId =
        call.callerId === userKey ? call.recipientId : call.callerId;

      emitToUser(otherUserId, "call:ice-candidate", {
        callId,
        candidate,
      });
    });

    // End an active call.
    socket.on("call:end", (payload) => {
      const { callId } = payload || {};
      const call = activeCalls.get(callId);

      if (
        !call ||
        (call.callerId !== userKey && call.recipientId !== userKey)
      ) {
        return;
      }

      finishCall(callId, "ended");
    });

    // Track multiple tabs/devices for the same account.
    if (!onlineUsers.has(userKey)) {
      onlineUsers.set(userKey, new Set());
    }

    onlineUsers.get(userKey).add(socket.id);

    console.log(`Socket connected: ${user.userId}`);

    // Mark pending messages as delivered when the user reconnects,
    // even if they remain on the dashboard without opening a conversation.
    const updateReconnectDelivery = async () => {
      try {
        const conversations = await Conversation.find({
          participants: user._id,
        }).select("_id");

        if (conversations.length === 0) return;

        const conversationIds = conversations.map(
          (conversation) => conversation._id,
        );

        const pendingMessages = await Message.find({
          conversation: { $in: conversationIds },
          sender: { $ne: user._id },
          status: "sent",
        }).select("_id sender");

        if (pendingMessages.length === 0) return;

        const messageIds = pendingMessages.map((message) => message._id);

        await Message.updateMany(
          {
            _id: { $in: messageIds },
            status: "sent",
          },
          {
            $set: { status: "delivered" },
          },
        );

        // Notify the original senders' active browser sessions.
        for (const message of pendingMessages) {
          const senderKey = String(message.sender);
          const senderSockets = onlineUsers.get(senderKey);

          if (senderSockets) {
            for (const senderSocketId of senderSockets) {
              io.to(senderSocketId).emit("message:status", {
                messageId: String(message._id),
                status: "delivered",
              });
            }
          }
        }

        console.log(`Reconnect delivery updated for ${user.userId}`);
      } catch (error) {
        console.error("Reconnect delivery update error:", error);
      }
    };

    // Run reconnect delivery update without blocking the connection.
    updateReconnectDelivery();

    // Join only conversations where this user is a participant.
    socket.on("conversation:join", async (payload, acknowledge) => {
      const ack = typeof acknowledge === "function" ? acknowledge : () => {};

      try {
        const conversationId = payload?.conversationId;

        if (
          typeof conversationId !== "string" ||
          !/^[a-f\d]{24}$/i.test(conversationId)
        ) {
          return ack({
            success: false,
            message: "Invalid conversation ID.",
          });
        }

        const conversation = await Conversation.findOne({
          _id: conversationId,
          participants: user._id,
        }).populate("participants", "userId username");

        if (!conversation) {
          return ack({
            success: false,
            message: "Conversation not found.",
          });
        }

        const room = getRoom(conversationId);

        await socket.join(room);

        // Mark previously sent messages as delivered when recipient joins.
        const pendingMessages = await Message.find({
          conversation: conversation._id,
          sender: { $ne: user._id },
          status: "sent",
        }).select("_id");

        if (pendingMessages.length > 0) {
          const messageIds = pendingMessages.map((message) => message._id);

          await Message.updateMany(
            {
              _id: { $in: messageIds },
              status: "sent",
            },
            {
              $set: { status: "delivered" },
            },
          );

          for (const messageId of messageIds) {
            io.to(room).emit("message:status", {
              messageId: String(messageId),
              status: "delivered",
            });
          }
        }

        const otherParticipant = conversation.participants.find(
          (participant) => String(participant._id) !== userKey,
        );

        const otherKey = String(otherParticipant._id);

        ack({
          success: true,
          message: "Joined conversation successfully.",
          conversationId,
        });

        socket.emit("presence:state", {
          userId: otherParticipant.userId,
          online:
            onlineUsers.has(otherKey) && onlineUsers.get(otherKey).size > 0,
        });

        // Tell the other participant that this user is online.
        socket.to(room).emit("presence:update", {
          userId: user.userId,
          online: true,
        });
      } catch (error) {
        console.error("Socket conversation join error:", error);

        ack({
          success: false,
          message: "Unable to join conversation.",
        });
      }
    });

    socket.on("conversation:leave", (payload) => {
      const conversationId = payload?.conversationId;

      if (
        typeof conversationId === "string" &&
        /^[a-f\d]{24}$/i.test(conversationId)
      ) {
        socket.leave(getRoom(conversationId));
      }
    });

    // Mark incoming messages as read.
    socket.on("messages:read", async (payload, acknowledge) => {
      const ack = typeof acknowledge === "function" ? acknowledge : () => {};

      try {
        const conversationId = payload?.conversationId;

        if (
          typeof conversationId !== "string" ||
          !/^[a-f\d]{24}$/i.test(conversationId)
        ) {
          return ack({
            success: false,
            message: "Invalid conversation or not joined.",
          });
        }

        const room = getRoom(conversationId);

        if (!socket.rooms.has(room)) {
          return ack({
            success: false,
            message: "Invalid conversation or not joined.",
          });
        }

        const conversation = await Conversation.findOne({
          _id: conversationId,
          participants: user._id,
        });

        if (!conversation) {
          return ack({
            success: false,
            message: "Conversation not found.",
          });
        }

        const unreadMessages = await Message.find({
          conversation: conversation._id,
          sender: { $ne: user._id },
          status: { $ne: "read" },
        }).select("_id");

        if (unreadMessages.length === 0) {
          return ack({
            success: true,
            count: 0,
          });
        }

        const messageIds = unreadMessages.map((message) => message._id);

        const readAt = new Date();

        await Message.updateMany(
          {
            _id: { $in: messageIds },
            status: { $ne: "read" },
          },
          {
            $set: {
              status: "read",
              readAt,
            },
          },
        );

        // Notify both participants about the read receipts.
        for (const messageId of messageIds) {
          io.to(room).emit("message:status", {
            messageId: String(messageId),
            status: "read",
            readAt,
          });
        }

        ack({
          success: true,
          count: messageIds.length,
        });
      } catch (error) {
        console.error("Socket read receipt error:", error);

        ack({
          success: false,
          message: "Unable to update read receipts.",
        });
      }
    });

    // Send and persist a real-time text message.
    socket.on("message:send", async (payload, acknowledge) => {
      const ack = typeof acknowledge === "function" ? acknowledge : () => {};

      try {
        const result = socketMessageSchema.safeParse(payload);

        if (!result.success) {
          return ack({
            success: false,
            message: "Invalid message data.",
            errors: result.error.issues.map((issue) => ({
              field: issue.path.join("."),
              message: issue.message,
            })),
          });
        }

        const { conversationId, content } = result.data;
        const room = getRoom(conversationId);

        // Require the socket to join the conversation first.
        if (!socket.rooms.has(room)) {
          return ack({
            success: false,
            message: "Join the conversation before sending messages.",
          });
        }

        const conversation = await Conversation.findOne({
          _id: conversationId,
          participants: user._id,
        });

        if (!conversation) {
          return ack({
            success: false,
            message: "Conversation not found.",
          });
        }

        // Check whether the recipient is currently inside this conversation.

        // Check whether the recipient is online anywhere,
        // including the dashboard or another browser tab.
        const recipientId = conversation.participants.find(
          (participantId) => String(participantId) !== userKey,
        );

        const recipientKey = String(recipientId);

        const recipientOnline =
          onlineUsers.has(recipientKey) &&
          onlineUsers.get(recipientKey).size > 0;

        // Save as delivered if the recipient is online.
        const message = await Message.create({
          conversation: conversation._id,
          sender: user._id,
          content,
          status: recipientOnline ? "delivered" : "sent",
        });

        await Conversation.updateOne(
          { _id: conversation._id },
          {
            $max: {
              lastMessageAt: message.createdAt,
            },
          },
        );

        await message.populate("sender", "userId username avatarUrl");

        const messageData = message.toObject();

        // Deliver to both participants, including the sender.
        // Deliver to both participants inside the conversation.
        io.to(room).emit("message:new", messageData);

        // Notify the recipient even when they are on the dashboard.
        const recipientSockets = onlineUsers.get(recipientKey);

        if (recipientSockets) {
          for (const socketId of recipientSockets) {
            io.to(socketId).emit("conversation:unread", {
              conversationId: String(conversation._id),
            });
          }
        }

        ack({
          success: true,
          message: "Message sent successfully.",
          data: messageData,
        });
      } catch (error) {
        console.error("Socket send message error:", error);

        ack({
          success: false,
          message: "Unable to send message.",
        });
      }
    });

    // Typing indicators are visible only inside the joined room.
    socket.on("typing:start", (payload) => {
      const conversationId = payload?.conversationId;

      if (
        typeof conversationId === "string" &&
        socket.rooms.has(getRoom(conversationId))
      ) {
        socket.to(getRoom(conversationId)).emit("typing:update", {
          userId: user.userId,
          isTyping: true,
        });
      }
    });

    socket.on("typing:stop", (payload) => {
      const conversationId = payload?.conversationId;

      if (
        typeof conversationId === "string" &&
        socket.rooms.has(getRoom(conversationId))
      ) {
        socket.to(getRoom(conversationId)).emit("typing:update", {
          userId: user.userId,
          isTyping: false,
        });
      }
    });

    socket.on("disconnect", async () => {
      const joinedRooms = [...socket.rooms].filter((room) =>
        room.startsWith("conversation:"),
      );

      const userSockets = onlineUsers.get(userKey);

      // End an active call if this user has no remaining connections.
      if (userSockets && userSockets.size === 1) {
        const callId = userActiveCalls.get(userKey);

        if (callId) {
          finishCall(callId, "disconnected");
        }
      }

      if (userSockets) {
        userSockets.delete(socket.id);

        if (userSockets.size === 0) {
          onlineUsers.delete(userKey);

          await User.updateOne(
            { _id: user._id },
            {
              $set: {
                lastSeen: new Date(),
              },
            },
          ).catch((error) => {
            console.error("Last seen update error:", error);
          });

          // Notify participants in conversations this socket had joined.
          for (const room of joinedRooms) {
            socket.to(room).emit("presence:update", {
              userId: user.userId,
              online: false,
            });
          }
        }
      }

      console.log(`Socket disconnected: ${user.userId}`);
    });
  });
};
