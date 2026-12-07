import "dotenv/config";
import { Readable } from "node:stream";
import { v2 as cloudinary } from "cloudinary";
import multer from "multer";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE, files: 1, fields: 10 },
  fileFilter(_req, file, callback) {
    if (!allowedImageTypes.has(file.mimetype)) {
      return callback(new Error("Choose a JPG, PNG, or WebP image."));
    }
    return callback(null, true);
  },
});

export function uploadLivestockImage(req, res, next) {
  upload.single("image")(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "Image must be 8 MB or smaller." });
    }
    if (error instanceof multer.MulterError) {
      return res.status(400).json({ message: "Upload one image file at a time." });
    }
    return res.status(400).json({ message: error.message });
  });
}

export function uploadImageToCloudinary(file) {
  if (!file?.buffer) {
    return Promise.reject(new Error("An image file is required."));
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "farm_stock",
        resource_type: "image",
        transformation: [{ width: 1600, height: 1600, crop: "limit" }],
      },
      (error, result) => {
        if (error) return reject(error);
        if (!result?.secure_url || !result.public_id) {
          return reject(new Error("Cloudinary returned an incomplete upload result."));
        }
        return resolve({
          image: result.secure_url,
          imagePublicId: result.public_id,
        });
      },
    );

    const source = Readable.from([file.buffer]);
    source.once("error", reject);
    stream.once("error", reject);
    source.pipe(stream);
  });
}

export async function deleteCloudinaryImage(publicId) {
  if (!publicId) return;
  await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
}
