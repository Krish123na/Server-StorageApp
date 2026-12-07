import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { mkdir } from "fs/promises";
import path from "path";
import directoryRoutes from "./routes/directoryRoutes.js";
import fileRoutes from "./routes/fileRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import shareRoutes from "./routes/shareRoutes.js";
import checkAuth from "./middlewares/authMiddleware.js";
import { connectDB } from "./config/db.js";
import { isCloudinaryConfigured } from "./config/cloudinary.js";

const PORT = process.env.PORT || 4000;
const COOKIE_SECRET = process.env.COOKIE_SECRET || "mysecretkey12345";
const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || "./storage");

await mkdir(STORAGE_DIR, { recursive: true });
await connectDB();

const app = express();

app.set("trust proxy", 1);

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/$/, "");
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  })
);

app.use(cookieParser(COOKIE_SECRET));
app.use(express.json());

app.get("/", (req, res) => {
  res.status(200).json({ status: "ok", service: "StorageApp API" });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "healthy",
    storage: isCloudinaryConfigured() ? "cloudinary" : "local",
  });
});

app.use("/directory", checkAuth, directoryRoutes);
app.use("/file", checkAuth, fileRoutes);
app.use("/user", userRoutes);
app.use("/auth", authRoutes);
app.use("/share", shareRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res
    .status(err.status || 500)
    .json({ error: err.message || "Something went wrong!" });
});

app.listen(PORT, () => {
  console.log(`Server started on port ${PORT}`);
});
