// backend/middleware/upload.js
const multer = require("multer");
const { CloudinaryStorage } = require("multer-storage-cloudinary");
const cloudinary = require("../config/cloudinary");

// Cloudinary storage with reduced bandwidth
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: "afrisocial",
    upload_preset: "afrisocial_profiles",
    resource_type: "auto", // auto detect images/videos
    allowed_formats: ["jpg", "jpeg", "png", "webp", "mp4", "mov"],
    transformation: [
      { quality: "auto", fetch_format: "auto", width: 720, crop: "limit", duration: 60 },
    ],
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024 }, // max size 30MB
});

module.exports = upload;
