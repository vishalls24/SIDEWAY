import { z } from "zod";

export const sendMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, "Message cannot be empty.")
      .max(5000, "Message cannot exceed 5000 characters."),
  })
  .strict();

export const messageIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid message ID.");

export const getMessagesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(30),

    before: messageIdSchema.optional(),
  })
  .strict();
