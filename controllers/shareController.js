import crypto from "crypto";
import path from "path";
import { Readable } from "stream";
import mime from "mime-types";
import { ObjectId } from "mongodb";
import ShareLink from "../models/shareLinkModel.js";
import File from "../models/fileModel.js";

const getStorageDir = () =>
  path.resolve(process.env.STORAGE_DIR || "./storage");

export const createShareLink = async (req, res, next) => {
  try {
    const { fileId } = req.params;
    if (!ObjectId.isValid(fileId)) {
      return res.status(400).json({ error: "Invalid file ID" });
    }

    const fileData = await File.findOne({
      _id: fileId,
      userId: req.user._id,
    }).lean();

    if (!fileData) {
      return res.status(404).json({ error: "File not found!" });
    }

    const rawHours = Number(req.body.expiresInHours);
    const hours =
      Number.isFinite(rawHours) && rawHours > 0 && rawHours <= 720
        ? rawHours
        : 24;

    const token = crypto.randomBytes(16).toString("hex");
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

    await ShareLink.create({
      token,
      fileId: fileData._id,
      userId: req.user._id,
      expiresAt,
    });

    return res.status(201).json({
      token,
      expiresAt,
    });
  } catch (err) {
    next(err);
  }
};

export const getSharedFileInfo = async (req, res, next) => {
  try {
    const { token } = req.params;
    const shareLink = await ShareLink.findOne({ token }).lean();

    if (!shareLink || new Date() > new Date(shareLink.expiresAt)) {
      return res
        .status(410)
        .json({ error: "This share link has expired or is invalid." });
    }

    const fileData = await File.findById(shareLink.fileId).lean();
    if (!fileData) {
      return res
        .status(404)
        .json({ error: "This file was deleted by the owner." });
    }

    return res.status(200).json({
      id: fileData._id,
      name: fileData.name,
      extension: fileData.extension,
      size: fileData.size ?? null,
      createdAt: fileData.createdAt || fileData._id.getTimestamp(),
      expiresAt: shareLink.expiresAt,
    });
  } catch (err) {
    next(err);
  }
};

export const getSharedFileContent = async (req, res, next) => {
  try {
    const { token } = req.params;
    const shareLink = await ShareLink.findOne({ token }).lean();

    if (!shareLink || new Date() > new Date(shareLink.expiresAt)) {
      return res
        .status(410)
        .json({ error: "This share link has expired or is invalid." });
    }

    const fileData = await File.findById(shareLink.fileId).lean();
    if (!fileData) {
      return res
        .status(404)
        .json({ error: "This file was deleted by the owner." });
    }

    const isDownload = req.query.action === "download";

    if (fileData.cloudinaryUrl) {
      const fetchHeaders = {};
      if (req.headers.range) {
        fetchHeaders.Range = req.headers.range;
      }

      const upstream = await fetch(fileData.cloudinaryUrl, {
        headers: fetchHeaders,
      });

      if (!upstream.ok || !upstream.body) {
        return res
          .status(404)
          .json({ error: "File could not be fetched from cloud storage!" });
      }

      if (upstream.status === 206) {
        res.status(206);
        const contentRange = upstream.headers.get("content-range");
        if (contentRange) res.setHeader("Content-Range", contentRange);
      }

      const acceptRanges = upstream.headers.get("accept-ranges");
      if (acceptRanges) res.setHeader("Accept-Ranges", acceptRanges);

      const contentType =
        mime.lookup(fileData.name) ||
        upstream.headers.get("content-type") ||
        "application/octet-stream";

      res.setHeader("Content-Type", contentType);

      const encodedName = encodeURIComponent(fileData.name);
      res.setHeader(
        "Content-Disposition",
        `${isDownload ? "attachment" : "inline"}; filename="${encodedName}"; filename*=UTF-8''${encodedName}`
      );

      const contentLength = upstream.headers.get("content-length");
      if (contentLength) {
        res.setHeader("Content-Length", contentLength);
      }

      Readable.fromWeb(upstream.body).pipe(res);
      return;
    }

    const filePath = path.join(
      getStorageDir(),
      `${fileData._id.toString()}${fileData.extension}`
    );

    if (isDownload) {
      return res.download(filePath, fileData.name, (err) => {
        if (!res.headersSent && err) {
          return res.status(404).json({ error: "File not found on disk!" });
        }
      });
    }

    return res.sendFile(filePath, (err) => {
      if (!res.headersSent && err) {
        return res.status(404).json({ error: "File not found on disk!" });
      }
    });
  } catch (err) {
    next(err);
  }
};
