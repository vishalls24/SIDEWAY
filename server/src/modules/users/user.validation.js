import { z } from "zod";

export const updateProfileSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, "Username must be at least 3 characters")
      .max(30, "Username cannot exceed 30 characters")
      .optional(),

    bio: z
      .string()
      .trim()
      .max(160, "Bio cannot exceed 160 characters")
      .optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "Provide at least one field to update.",
  );

export const userIdSchema = z.object({
  userId: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^SW-[A-HJ-NP-Z2-9]{6}$/, "Enter a valid SIDEWAY ID."),
});
