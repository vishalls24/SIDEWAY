import { z } from "zod";

export const createConversationSchema = z
  .object({
    userId: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^SW-[A-HJ-NP-Z2-9]{6}$/, "Enter a valid SIDEWAY ID."),
  })
  .strict();

export const conversationIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid conversation ID.");
