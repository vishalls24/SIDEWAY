import express from "express";

import {
  createConversation,
  getConversations,
  getConversation,
} from "./conversation.controller.js";

import { protect } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";

import {
  createConversationSchema,
  conversationIdSchema,
} from "./conversation.validation.js";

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

router.post("/", validate(createConversationSchema), createConversation);

router.get("/", getConversations);

router.get("/:conversationId", validateConversationId, getConversation);

export default router;
