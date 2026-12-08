import express from "express";

import { getProfile, updateProfile, getUserById } from "./user.controller.js";

import { protect } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { updateProfileSchema, userIdSchema } from "./user.validation.js";

const router = express.Router();

// All user routes require authentication
router.use(protect);

// Get your own profile
router.get("/me", getProfile);

// Update your own profile
router.patch("/me", validate(updateProfileSchema), updateProfile);

// Find another user by exact SIDEWAY ID
router.get(
  "/:userId",
  (req, res, next) => {
    const result = userIdSchema.safeParse({
      userId: req.params.userId,
    });

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid SIDEWAY ID.",
      });
    }

    req.params.userId = result.data.userId;
    next();
  },
  getUserById,
);

export default router;
