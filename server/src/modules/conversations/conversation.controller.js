import User from "../../models/User.js";
import Conversation from "../../models/Conversation.js";
import Message from "../../models/Message.js";

const populateParticipants = (query) => {
  return query.populate("participants", "userId username bio avatarUrl");
};

// Start or retrieve an existing one-to-one conversation
export const createConversation = async (req, res) => {
  let participantKey;

  try {
    const targetUser = await User.findOne({
      userId: req.body.userId,
    }).select("_id userId username bio avatarUrl");

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: "No SIDEWAY user found with this ID.",
      });
    }

    if (targetUser._id.equals(req.user._id)) {
      return res.status(400).json({
        success: false,
        message: "You cannot start a conversation with yourself.",
      });
    }

    participantKey = [String(req.user._id), String(targetUser._id)]
      .sort()
      .join(":");

    let conversation = await populateParticipants(
      Conversation.findOne({ participantKey }),
    );

    if (conversation) {
      return res.status(200).json({
        success: true,
        message: "Conversation already exists.",
        conversation,
      });
    }

    conversation = await Conversation.create({
      participants: [req.user._id, targetUser._id],
    });

    conversation = await populateParticipants(
      Conversation.findById(conversation._id),
    );

    return res.status(201).json({
      success: true,
      message: "Conversation created successfully.",
      conversation,
    });
  } catch (error) {
    // Handle simultaneous requests for the same two users
    if (error.code === 11000 && participantKey) {
      const existing = await populateParticipants(
        Conversation.findOne({ participantKey }),
      );

      if (existing) {
        return res.status(200).json({
          success: true,
          message: "Conversation already exists.",
          conversation: existing,
        });
      }
    }

    console.error("Create conversation error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create conversation.",
    });
  }
};

// Get all conversations belonging to the logged-in user
export const getConversations = async (req, res) => {
  try {
    const conversations = await populateParticipants(
      Conversation.find({
        participants: req.user._id,
      }).sort({
        lastMessageAt: -1,
        updatedAt: -1,
      }),
    );

    const conversationIds = conversations.map(
      (conversation) => conversation._id,
    );

    // Count unread messages in each conversation
    const unreadMessages = await Message.aggregate([
      {
        $match: {
          conversation: { $in: conversationIds },
          sender: { $ne: req.user._id },
          status: { $ne: "read" },
        },
      },
      {
        $group: {
          _id: "$conversation",
          count: { $sum: 1 },
        },
      },
    ]);

    // Get the latest message from each conversation
    const latestMessages = await Message.aggregate([
      {
        $match: {
          conversation: { $in: conversationIds },
        },
      },
      {
        $sort: { createdAt: -1 },
      },
      {
        $group: {
          _id: "$conversation",
          message: { $first: "$$ROOT" },
        },
      },
    ]);

    // Create lookup maps
    const unreadCounts = new Map(
      unreadMessages.map((item) => [String(item._id), item.count]),
    );

    const latestMessageMap = new Map(
      latestMessages.map((item) => [String(item._id), item.message]),
    );

    // Attach unread count and latest message to every conversation
    const conversationsWithUnread = conversations.map((conversation) => {
      const conversationId = String(conversation._id);
      const latestMessage = latestMessageMap.get(conversationId);

      return {
        ...conversation.toObject(),
        unreadCount: unreadCounts.get(conversationId) || 0,
        lastMessage: latestMessage
          ? {
              content: latestMessage.content,
              createdAt: latestMessage.createdAt,
              isOwn: String(latestMessage.sender) === String(req.user._id),
            }
          : null,
      };
    });

    return res.status(200).json({
      success: true,
      count: conversationsWithUnread.length,
      conversations: conversationsWithUnread,
    });
  } catch (error) {
    console.error("Get conversations error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve conversations.",
    });
  }
};

// Get one conversation, only if the logged-in user participates
export const getConversation = async (req, res) => {
  try {
    const conversation = await populateParticipants(
      Conversation.findOne({
        _id: req.params.conversationId,
        participants: req.user._id,
      }),
    );

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found.",
      });
    }

    return res.status(200).json({
      success: true,
      conversation,
    });
  } catch (error) {
    console.error("Get conversation error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve conversation.",
    });
  }
};
