import mongoose from "mongoose";
import { randomInt } from "node:crypto";

const generateUserId = () => {
  const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  let id = "SW-";

  for (let i = 0; i < 6; i++) {
    id += characters[randomInt(characters.length)];
  }

  return id;
};

const userSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      unique: true,
      immutable: true,
      default: generateUserId,
    },

    username: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    avatarUrl: {
      type: String,
      default: null,
    },

    bio: {
      type: String,
      maxlength: 160,
      default: "",
    },

    lastSeen: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

const User = mongoose.model("User", userSchema);

export default User;
