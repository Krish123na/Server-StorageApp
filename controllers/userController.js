import Directory from "../models/directoryModel.js";
import User from "../models/userModel.js";
import Session from "../models/sessionModel.js";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import { getCookieOptions, getClearCookieOptions } from "../utils/cookieOptions.js";

export const register = async (req, res, next) => {
  const { name, email, password } = req.body;
  try {
    const foundUser = await User.findOne({ email }).lean();
    if (foundUser) {
      return res.status(409).json({
        error: "User already exists",
        message:
          "A user with this email address already exists. Please try logging in or use a different email.",
      });
    }

    const hashPassword = await bcrypt.hash(password, 12);
    const dbSession = await mongoose.startSession();

    try {
      const rootDirId = new mongoose.Types.ObjectId();
      const userId = new mongoose.Types.ObjectId();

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
          password: hashPassword,
          picture: "",
          rootDirId,
        },
        { session: dbSession }
      );

      await dbSession.commitTransaction();
      return res.status(201).json({ message: "User Registered" });
    } catch (err) {
      await dbSession.abortTransaction();
      if (err.code === 121) {
        return res
          .status(400)
          .json({ error: "Invalid input, please enter valid details" });
      }
      throw err;
    } finally {
      await dbSession.endSession();
    }
  } catch (err) {
    next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user || !user.password) {
      return res.status(404).json({ error: "Invalid Credentials" });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(404).json({ error: "Invalid Credentials" });
    }

    const allSessions = await Session.find({ userId: user._id }).sort({ createdAt: 1 });
    if (allSessions.length >= 2) {
      await allSessions[0].deleteOne();
    }

    const userSession = await Session.create({ userId: user._id });

    res.cookie("sid", userSession.id, getCookieOptions());
    return res.json({ message: "logged in" });
  } catch (err) {
    next(err);
  }
};

export const getCurrentUser = (req, res) => {
  res.status(200).json({
    name: req.user.name,
    email: req.user.email,
    picture: req.user.picture || "",
  });
};

export const logout = async (req, res, next) => {
  try {
    const { sid } = req.signedCookies;
    if (sid) {
      await Session.findByIdAndDelete(sid);
    }
    res.clearCookie("sid", getClearCookieOptions());
    res.clearCookie("token", getClearCookieOptions());
    return res.status(204).end();
  } catch (err) {
    next(err);
  }
};

export const logoutAll = async (req, res, next) => {
  try {
    if (req.user && req.user._id) {
      await Session.deleteMany({ userId: req.user._id });
    }
    res.clearCookie("sid", getClearCookieOptions());
    res.clearCookie("token", getClearCookieOptions());
    return res.status(204).end();
  } catch (err) {
    next(err);
  }
};
