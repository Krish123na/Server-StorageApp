import mongoose, { Types } from "mongoose";
import User from "../models/userModel.js";
import { verifyIdToken } from "../services/googleAuthService.js";
import Directory from "../models/directoryModel.js";
import Session from "../models/sessionModel.js";
import { getCookieOptions } from "../utils/cookieOptions.js";

export const loginWithGoogle = async (req, res, next) => {
  try {
    const { idToken } = req.body;
    if (!idToken) {
      return res.status(400).json({ error: "Missing Google ID token" });
    }

    const userData = await verifyIdToken(idToken);
    const { name, email, picture } = userData;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      if (picture && existingUser.picture !== picture) {
        existingUser.picture = picture;
        await existingUser.save();
      }

      const allSessions = await Session.find({ userId: existingUser._id }).sort({
        createdAt: 1,
      });
      if (allSessions.length >= 2) {
        await allSessions[0].deleteOne();
      }

      const userSession = await Session.create({ userId: existingUser._id });
      res.cookie("sid", userSession.id, getCookieOptions());
      return res.status(200).json({ message: "logged in" });
    }

    const dbSession = await mongoose.startSession();
    try {
      const rootDirId = new Types.ObjectId();
      const userId = new Types.ObjectId();

      dbSession.startTransaction();

      await Directory.create(
        [
          {
            _id: rootDirId,
            name: `root-${email}`,
            parentDirId: null,
            userId,
          },
        ],
        { session: dbSession }
      );

      await User.collection.insertOne(
        {
          _id: userId,
          name,
          email,
          picture: picture || "",
          rootDirId,
        },
        { session: dbSession }
      );

      await dbSession.commitTransaction();

      const userSession = await Session.create({ userId });
      res.cookie("sid", userSession.id, getCookieOptions());

      return res.status(201).json({ message: "Account created and logged in" });
    } catch (err) {
      await dbSession.abortTransaction();
      throw err;
    } finally {
      await dbSession.endSession();
    }
  } catch (err) {
    next(err);
  }
};
