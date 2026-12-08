import express from "express";

import { sendMessage, getMessages } from "./message.controller.js";

import { protect } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";

import { sendMessageSchema } from "./message.validation.js";
import { conversationIdSchema } from "../conversations/conversation.validation.js";

const router = express.Router();

router.use(protect);

const validateConversationId = (req, res, next) => {
  const result = conversationIdSchema.safeParse(req.params.conversationId);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid conversation ID.",
    });
  }

  next();
};

router.post(
  "/:conversationId",
  validateConversationId,
  validate(sendMessageSchema),
  sendMessage,
);

router.get("/:conversationId", validateConversationId, getMessages);

export default router;
