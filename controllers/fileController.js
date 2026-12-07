import { createWriteStream } from "fs";
import { mkdir, rm } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import mime from "mime-types";
import File from "../models/fileModel.js";
import Directory from "../models/directoryModel.js";
import ShareLink from "../models/shareLinkModel.js";
import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary.js";

const getStorageDir = () =>
  path.resolve(process.env.STORAGE_DIR || "./storage");

function getCloudinaryResourceType(extension) {
  const ext = (extension || "").toLowerCase();
  const imageExts = [
    ".jpg",
    ".jpeg",
    ".png",
    ".gif",
    ".webp",
    ".bmp",
    ".svg",
    ".ico",
    ".avif",
    ".tiff",
  ];
  const videoExts = [
    ".mp4",
    ".mov",
    ".avi",
    ".mkv",
    ".webm",
    ".mp3",
    ".wav",
    ".ogg",
    ".m4a",
  ];
  if (imageExts.includes(ext)) return "image";
  if (videoExts.includes(ext)) return "video";
  return "raw";
}

export const uploadFile = async (req, res, next) => {
  const parentDirId = req.params.parentDirId || req.user.rootDirId;
  try {
    const parentDirData = await Directory.findOne({
      _id: parentDirId,
      userId: req.user._id,
    });

    if (!parentDirData) {
      return res.status(404).json({ error: "Parent directory not found!" });
    }

    const rawFilename = req.headers.filename || "untitled";
    const filename = decodeURIComponent(rawFilename);
    const extension = path.extname(filename);
    const declaredSize = Number(req.headers["content-length"]);

    const insertedFile = await File.create({
      extension,
      name: filename,
      size: Number.isFinite(declaredSize) ? declaredSize : null,
      parentDirId: parentDirData._id,
      userId: req.user._id,
    });

    const fileId = insertedFile._id.toString();

    if (isCloudinaryConfigured()) {
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true,
      });

      const resourceType = getCloudinaryResourceType(extension);
      const publicId =
        resourceType === "raw" ? `${fileId}${extension}` : fileId;

      let aborted = false;

      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: "storage_app",
          public_id: publicId,
          resource_type: resourceType,
        },
        async (error, result) => {
          if (aborted) {
            if (result?.public_id) {
              await cloudinary.uploader
                .destroy(result.public_id, {
                  resource_type: result.resource_type || resourceType,
                })
                .catch(() => {});
            }
            return;
          }

          if (error || !result) {
            console.error("Cloudinary upload error:", error);
            await File.deleteOne({ _id: insertedFile._id }).catch(() => {});
            if (!res.headersSent) {
              return res
                .status(500)
                .json({ error: "Cloud upload failed. Check Cloudinary keys." });
            }
            return;
          }

          try {
            insertedFile.cloudinaryUrl = result.secure_url;
            insertedFile.cloudinaryPublicId = result.public_id;
            insertedFile.cloudinaryResourceType =
              result.resource_type || resourceType;
            if (typeof result.bytes === "number") {
              insertedFile.size = result.bytes;
            }
            await insertedFile.save();

            if (!res.headersSent) {
              return res
                .status(201)
                .json({ message: "File Uploaded to Cloud" });
            }
          } catch (dbErr) {
            console.error("DB save after Cloudinary upload failed:", dbErr);
            if (!res.headersSent) {
              return res
                .status(500)
                .json({ error: "Failed to save file record" });
            }
          }
        }
      );

      req.on("aborted", async () => {
        aborted = true;
        uploadStream.destroy();
        await File.deleteOne({ _id: insertedFile._id }).catch(() => {});
      });

      req.on("error", async () => {
        aborted = true;
        uploadStream.destroy();
        await File.deleteOne({ _id: insertedFile._id }).catch(() => {});
        if (!res.headersSent) {
          res.status(500).json({ error: "Could not upload file" });
        }
      });

      req.pipe(uploadStream);
      return;
    }

    // Local disk fallback
    const storageDir = getStorageDir();
    await mkdir(storageDir, { recursive: true });
    const fullFilePath = path.join(storageDir, `${fileId}${extension}`);

    const writeStream = createWriteStream(fullFilePath);
    let cleanedUp = false;

    const cleanupPartial = async () => {
      if (cleanedUp) return;
      cleanedUp = true;
      writeStream.destroy();
      await File.deleteOne({ _id: insertedFile._id }).catch(() => {});
      await rm(fullFilePath, { force: true }).catch(() => {});
    };

    req.on("aborted", cleanupPartial);
    req.on("error", async () => {
      await cleanupPartial();
      if (!res.headersSent) {
        res.status(500).json({ error: "Could not upload file" });
      }
    });

    writeStream.on("error", async () => {
      await cleanupPartial();
      if (!res.headersSent) {
        res.status(500).json({ error: "Could not save file to storage" });
      }
    });

    writeStream.on("finish", async () => {
      if (!cleanedUp) {
        await File.updateOne(
          { _id: insertedFile._id },
          { size: writeStream.bytesWritten }
        ).catch(() => {});
        if (!res.headersSent) {
          res.status(201).json({ message: "File Uploaded" });
        }
      }
    });

    req.pipe(writeStream);
  } catch (err) {
    next(err);
  }
};

export const getFile = async (req, res, next) => {
  try {
    const { id } = req.params;
    const fileData = await File.findOne({
      _id: id,
      userId: req.user._id,
    }).lean();

    if (!fileData) {
      return res.status(404).json({ error: "File not found!" });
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
      if (isDownload) {
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${encodedName}"; filename*=UTF-8''${encodedName}`
        );
      } else {
        res.setHeader(
          "Content-Disposition",
          `inline; filename="${encodedName}"; filename*=UTF-8''${encodedName}`
        );
      }

      const contentLength = upstream.headers.get("content-length");
      if (contentLength) {
        res.setHeader("Content-Length", contentLength);
      }

      Readable.fromWeb(upstream.body).pipe(res);
      return;
    }

    const filePath = path.join(getStorageDir(), `${id}${fileData.extension}`);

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

export const renameFile = async (req, res, next) => {
  try {
    const { id } = req.params;
    const fileData = await File.findOne({
      _id: id,
      userId: req.user._id,
    });

    if (!fileData) {
      return res.status(404).json({ error: "File not found!" });
    }

    fileData.name = req.body.newFilename;
    await fileData.save();

    return res.status(200).json({ message: "Renamed" });
  } catch (err) {
    err.status = 500;
    next(err);
  }
};

export const deleteFile = async (req, res, next) => {
  try {
    const { id } = req.params;
    const fileData = await File.findOne({
      _id: id,
      userId: req.user._id,
    });

    if (!fileData) {
      return res.status(404).json({ error: "File not found!" });
    }

    if (fileData.cloudinaryPublicId && isCloudinaryConfigured()) {
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true,
      });
      await cloudinary.uploader
        .destroy(fileData.cloudinaryPublicId, {
          resource_type: fileData.cloudinaryResourceType || "raw",
        })
        .catch((err) => console.error("Cloudinary delete warning:", err));
    } else {
      const filePath = path.join(
        getStorageDir(),
        `${id}${fileData.extension}`
      );
      await rm(filePath, { force: true });
    }

    await ShareLink.deleteMany({ fileId: fileData._id }).catch(() => {});
    await fileData.deleteOne();
    return res.status(200).json({ message: "File Deleted Successfully" });
  } catch (err) {
    next(err);
  }
};
