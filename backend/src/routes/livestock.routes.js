import express from "express";
import {
  createLivestock,
  deleteLivestock,
  getAllLivestock,
  getLivestockById,
  updateLivestock,
} from "../controllers/livestockControllers.js";
import { uploadLivestockImage } from "../config/cloudinery.js";
import { admin, protectUser } from "../middlewares/authmiddleware.js";

const router = express.Router();

router.get("/", getAllLivestock);
router.get("/manage", protectUser, admin, getAllLivestock);
router.get("/:id", getLivestockById);
router.post("/", protectUser, admin, uploadLivestockImage, createLivestock);
router.put("/:id", protectUser, admin, uploadLivestockImage, updateLivestock);
router.delete("/:id", protectUser, admin, deleteLivestock);

export default router;
