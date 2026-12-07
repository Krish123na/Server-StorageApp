import Directory from "../models/directoryModel.js";
import { rm } from "fs/promises";
import path from "path";
import File from "../models/fileModel.js";
import ShareLink from "../models/shareLinkModel.js";
import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary.js";

const getStorageDir = () =>
  path.resolve(process.env.STORAGE_DIR || "./storage");

export const getDirectoryById = async (req, res, next) => {
  try {
    const user = req.user;
    const _id = req.params.id || user.rootDirId.toString();
    const directoryData = await Directory.findOne({
      _id,
      userId: user._id,
    }).lean();

    if (!directoryData) {
      return res.status(404).json({
        error: "Directory not found or you do not have access to it!",
      });
    }

    // Build breadcrumb chain from first subfolder below root down to current directory
    const pathChain = [];
    let currentDir = directoryData;
    const visited = new Set();

    while (
      currentDir &&
      currentDir.parentDirId &&
      !visited.has(currentDir._id.toString())
    ) {
      visited.add(currentDir._id.toString());
      pathChain.unshift({
        id: currentDir._id,
        name: currentDir.name,
      });
      currentDir = await Directory.findOne({
        _id: currentDir.parentDirId,
        userId: user._id,
      })
        .select("_id name parentDirId")
        .lean();
    }

    const files = await File.find({
      parentDirId: directoryData._id,
      userId: user._id,
    }).lean();

    const directories = await Directory.find({
      parentDirId: _id,
      userId: user._id,
    }).lean();

    return res.status(200).json({
      ...directoryData,
      path: pathChain,
      files: files.map((file) => ({
        ...file,
        id: file._id,
        size: file.size ?? null,
        createdAt: file.createdAt || file._id.getTimestamp(),
      })),
      directories: directories.map((dir) => ({
        ...dir,
        id: dir._id,
        createdAt: dir.createdAt || dir._id.getTimestamp(),
      })),
    });
  } catch (err) {
    next(err);
  }
};

export const createDirectory = async (req, res, next) => {
  const user = req.user;
  const parentDirId = req.params.parentDirId || user.rootDirId.toString();
  const rawHeader = req.headers.dirname;
  const dirname = rawHeader ? decodeURIComponent(rawHeader) : "New Folder";

  try {
    const parentDir = await Directory.findOne({
      _id: parentDirId,
      userId: user._id,
    }).lean();

    if (!parentDir) {
      return res
        .status(404)
        .json({ error: "Parent Directory Does not exist!" });
    }

    await Directory.create({
      name: dirname,
      parentDirId,
      userId: user._id,
    });

    return res.status(201).json({ message: "Directory Created!" });
  } catch (err) {
    if (err.code === 121) {
      return res
        .status(400)
        .json({ error: "Invalid input, please enter valid details" });
    }
    next(err);
  }
};

export const renameDirectory = async (req, res, next) => {
  const user = req.user;
  const { id } = req.params;
  const { newDirName } = req.body;
  try {
    const updated = await Directory.findOneAndUpdate(
      {
        _id: id,
        userId: user._id,
      },
      { name: newDirName }
    );
    if (!updated) {
      return res.status(404).json({ error: "Directory not found!" });
    }
    return res.status(200).json({ message: "Directory Renamed!" });
  } catch (err) {
    next(err);
  }
};

export const deleteDirectory = async (req, res, next) => {
  const { id } = req.params;
  try {
    if (id === req.user.rootDirId.toString()) {
      return res.status(400).json({ error: "Cannot delete root directory!" });
    }

    const directoryData = await Directory.findOne({
      _id: id,
      userId: req.user._id,
    })
      .select("_id")
      .lean();

    if (!directoryData) {
      return res.status(404).json({ error: "Directory not found!" });
    }

    async function getDirectoryContents(dirId) {
      let files = await File.find({ parentDirId: dirId })
        .select("extension cloudinaryPublicId cloudinaryResourceType")
        .lean();
      let directories = await Directory.find({ parentDirId: dirId })
        .select("_id")
        .lean();

      for (const { _id } of directories) {
        const { files: childFiles, directories: childDirectories } =
          await getDirectoryContents(_id);

        files = [...files, ...childFiles];
        directories = [...directories, ...childDirectories];
      }

      return { files, directories };
    }

    const { files, directories } = await getDirectoryContents(id);
    const storageDir = getStorageDir();
    const cloudEnabled = isCloudinaryConfigured();

    if (cloudEnabled) {
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true,
      });
    }

    for (const file of files) {
      if (file.cloudinaryPublicId && cloudEnabled) {
        await cloudinary.uploader
          .destroy(file.cloudinaryPublicId, {
            resource_type: file.cloudinaryResourceType || "raw",
          })
          .catch((err) => console.error("Cloudinary delete warning:", err));
      } else {
        await rm(
          path.join(storageDir, `${file._id.toString()}${file.extension}`),
          { force: true }
        );
      }
    }

    if (files.length > 0) {
      const fileIds = files.map(({ _id }) => _id);
      await ShareLink.deleteMany({ fileId: { $in: fileIds } }).catch(() => {});
      await File.deleteMany({ _id: { $in: fileIds } });
    }

    await Directory.deleteMany({
      _id: { $in: [...directories.map(({ _id }) => _id), id] },
    });

    return res.json({ message: "Directory deleted successfully" });
  } catch (err) {
    return next(err);
  }
};
