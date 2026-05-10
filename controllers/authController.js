import mongoose, { Types } from "mongoose";
import User from "../models/userModel.js";
import { verifyIdToken } from "../services/googleAuthService.js";
import { sendOtpService } from "../services/otpService.js";
import Directory from "../models/directoryModel.js";
import Session from "../models/sessionModel.js";
import OTP from "../models/otpModel.js";

export const sendOtp = async (req, res, next) => {
  const { email } = req.body; 
  const resData = await sendOtpService(email);
  res.status(201).json(resData);
}

export const verifyOtp = async (req, res, next) => {
  const { email, otp } = req.body;
  const otpRecord = await OTP.findOne({ email, otp });

  if (!otpRecord) {
    return res.status(400).json({ error: "OTP not found. Please request a new one." });
  }

  return res.status(200).json({ message: "OTP verified successfully." });

};

export const loginWithGoogle = async (req, res, next) => {
  const { idToken } = req.body;
  const userData = await verifyIdToken(idToken);
  const { name, email, picture, sub } = userData;
  const user = await User.findOne({ email }).lean();
  if (user) {
    const allSessions = await Session.find({ userId: user.id });
      if(allSessions.length >= 2) {
        await allSessions[0].deleteOne();
      }
    
      const session = await Session.create({ userId: user._id });
    
      res.cookie("sid", session.id, {
        httpOnly: true,
        signed: true,
        maxAge: 60 * 1000 * 60 * 24 * 7,
      });
    return res.status(200).json({ message: "logged in" });
  }
  const mongooseSession = await mongoose.startSession();

  try {
    const rootDirId = new Types.ObjectId();
    const userId = new Types.ObjectId();

    mongooseSession.startTransaction();

    await Directory.insertOne(
      {
        _id: rootDirId,
        name: `root-${email}`,
        parentDirId: null,
        userId,
      },
      { mongooseSession }
    );

     await User.insertOne(
      {
        _id: userId,
        name,
        email,
        picture,
        rootDirId,
      },
      { mongooseSession }
    );
    
      const session = await Session.create({ userId: userId });
    
      res.cookie("sid", session.id, {
        httpOnly: true,
        signed: true,
        maxAge: 60 * 1000 * 60 * 24 * 7,
      });

     await mongooseSession.commitTransaction();

     res.status(201).json({ message: "Account created and logged in" });
  } 
  catch (err) {
    mongooseSession.abortTransaction();
    next(err);
  }
};