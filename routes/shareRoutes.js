import express from "express";
import checkAuth from "../middlewares/authMiddleware.js";
import {
  createShareLink,
  getSharedFileContent,
  getSharedFileInfo,
} from "../controllers/shareController.js";

const router = express.Router();

// Authenticated owner creates a share link for a file
router.post("/:fileId", checkAuth, createShareLink);

// Public endpoints for anyone opening the shared link
router.get("/:token", getSharedFileInfo);
router.get("/:token/content", getSharedFileContent);

export default router;
