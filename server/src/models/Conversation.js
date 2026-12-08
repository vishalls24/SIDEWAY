import mongoose from "mongoose";

const conversationSchema = new mongoose.Schema(
  {
    participants: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
        },
      ],
      required: true,
      validate: {
        validator: function (participants) {
          return (
            participants.length === 2 &&
            String(participants[0]) !== String(participants[1])
          );
        },
        message: "A conversation must have exactly two different participants.",
      },
      immutable: true,
    },

    participantKey: {
      type: String,
      unique: true,
      immutable: true,
      select: false,
    },

    lastMessageAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

conversationSchema.pre("validate", function () {
  if (this.participants?.length === 2) {
    const ids = this.participants.map((id) => String(id)).sort();

    this.participantKey = ids.join(":");
  }
});

const Conversation = mongoose.model("Conversation", conversationSchema);

export default Conversation;
