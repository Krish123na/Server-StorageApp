import User from "../models/userModel.js";

export default async function checkAuth(req, res, next) {
  const { token } = req.signedCookies;
  if (!token) {
    return res.status(401).json({ error: "Not logged!" });
  }

  const {id, expiry: expiryTimeInSecs} = JSON.parse(token);

  const currentTimeInSecs = Math.round(Date.now() / 1000);

  if (currentTimeInSecs > expiryTimeInSecs) {
    res.clearCookie("token");
    return res.status(401).json({ error: "Session expired, please login again!" }); 
  }

  const user = await User.findOne({ _id: id }).lean();
  if (!user) {
    return res.status(401).json({ error: "Not logged!" });
  }

  req.user = user;
  next();
}
