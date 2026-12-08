import Conversation from "../../models/Conversation.js";
import Message from "../../models/Message.js";
import { getMessagesQuerySchema } from "./message.validation.js";

// Send a text message
export const sendMessage = async (req, res) => {
  try {
    const conversation = await Conversation.findOne({
      _id: req.params.conversationId,
      participants: req.user._id,
    });

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found.",
      });
    }

    const message = await Message.create({
      conversation: conversation._id,
      sender: req.user._id,
      content: req.body.content,
    });

    await Conversation.updateOne(
      { _id: conversation._id },
      { $max: { lastMessageAt: message.createdAt } },
    );

    await message.populate("sender", "userId username avatarUrl");

    req.app
      .get("io")
      ?.to(`conversation:${conversation._id}`)
      .emit("message:new", message.toObject());

    return res.status(201).json({
      success: true,
      message: "Message sent successfully.",
      data: message,
    });
  } catch (error) {
    console.error("Send message error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to send message.",
    });
  }
};

// Retrieve message history with cursor pagination
export const getMessages = async (req, res) => {
  try {
    const queryResult = getMessagesQuerySchema.safeParse(req.query);

    if (!queryResult.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination parameters.",
        errors: queryResult.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const { limit, before } = queryResult.data;

    const conversation = await Conversation.findOne({
      _id: req.params.conversationId,
      participants: req.user._id,
    }).select("_id");

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found.",
      });
    }

    const filter = {
      conversation: conversation._id,
    };

    if (before) {
      const cursorMessage = await Message.findOne({
        _id: before,
        conversation: conversation._id,
      }).select("_id createdAt");

      if (!cursorMessage) {
        return res.status(400).json({
          success: false,
          message: "Invalid message pagination cursor.",
        });
      }

      filter.$or = [
        { createdAt: { $lt: cursorMessage.createdAt } },
        {
          createdAt: cursorMessage.createdAt,
          _id: { $lt: cursorMessage._id },
        },
      ];
    }

    const results = await Message.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate("sender", "userId username avatarUrl")
      .lean();

    const hasMore = results.length > limit;
    const page = results.slice(0, limit);

    const nextCursor = hasMore ? String(page[page.length - 1]._id) : null;

    // Return messages from oldest to newest
    page.reverse();

    return res.status(200).json({
      success: true,
      count: page.length,
      messages: page,
      pagination: {
        limit,
        hasMore,
        nextCursor,
      },
    });
  } catch (error) {
    console.error("Get messages error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve messages.",
    });
  }
};
