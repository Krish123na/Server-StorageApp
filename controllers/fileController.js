import { createWriteStream } from "fs";
import { mkdir, rm } from "fs/promises";
import path from "path";
import File from "../models/fileModel.js";
import Directory from "../models/directoryModel.js";

const getStorageDir = () =>
  path.resolve(process.env.STORAGE_DIR || "./storage");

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

    const storageDir = getStorageDir();
    await mkdir(storageDir, { recursive: true });

    const insertedFile = await File.create({
      extension,
      name: filename,
      parentDirId: parentDirData._id,
      userId: req.user._id,
    });

    const fileId = insertedFile._id.toString();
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

    writeStream.on("finish", () => {
      if (!cleanedUp && !res.headersSent) {
        res.status(201).json({ message: "File Uploaded" });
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

    const filePath = path.join(
      getStorageDir(),
      `${id}${fileData.extension}`
    );

    if (req.query.action === "download") {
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
    }).select("extension");

    if (!fileData) {
      return res.status(404).json({ error: "File not found!" });
    }

    const filePath = path.join(
      getStorageDir(),
      `${id}${fileData.extension}`
    );
    await rm(filePath, { force: true });
    await fileData.deleteOne();

    return res.status(200).json({ message: "File Deleted Successfully" });
  } catch (err) {
    next(err);
  }
};
