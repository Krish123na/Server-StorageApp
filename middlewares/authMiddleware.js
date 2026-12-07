import Session from "../models/sessionModel.js";
import User from "../models/userModel.js";
import { getClearCookieOptions } from "../utils/cookieOptions.js";

export default async function checkAuth(req, res, next) {
  try {
    const { sid, token } = req.signedCookies;

    if (sid) {
      const session = await Session.findById(sid).lean();
      if (!session) {
        res.clearCookie("sid", getClearCookieOptions());
        return res.status(401).json({ error: "Session expired, please login again!" });
      }

      const user = await User.findById(session.userId).lean();
      if (!user) {
        res.clearCookie("sid", getClearCookieOptions());
        return res.status(401).json({ error: "Not logged in!" });
      }

      req.user = user;
      req.sessionId = sid;
      return next();
    }

    if (token) {
      const { id, expiry: expiryTimeInSecs } = JSON.parse(token);
      const currentTimeInSecs = Math.round(Date.now() / 1000);

      if (currentTimeInSecs > expiryTimeInSecs) {
        res.clearCookie("token", getClearCookieOptions());
        return res.status(401).json({ error: "Session expired, please login again!" });
      }

      const user = await User.findById(id).lean();
      if (!user) {
        res.clearCookie("token", getClearCookieOptions());
        return res.status(401).json({ error: "Not logged in!" });
      }

      req.user = user;
      return next();
    }

    return res.status(401).json({ error: "Not logged in!" });
  } catch (err) {
    return res.status(401).json({ error: "Authentication failed!" });
  }
}
