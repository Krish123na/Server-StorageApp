import { model, Schema } from "mongoose";

const shareLinkSchema = new Schema(
  {
    token: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    fileId: {
      type: Schema.Types.ObjectId,
      ref: "File",
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
  },
  {
    strict: "throw",
    timestamps: true,
  }
);

const ShareLink = model("ShareLink", shareLinkSchema);

export default ShareLink;
