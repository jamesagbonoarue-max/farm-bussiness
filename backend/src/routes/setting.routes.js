import { createSetting } from "../controllers/settings.js";
import express from "express";
import { protectUser,admin } from "../middlewares/authmiddleware.js";

const router=express.Router()
router.post('/create',protectUser,admin,createSetting)
router.get('/get',protectUser,admin,getSettings)
router.put('/update/:id',protectUser,admin,updateSettings)
export default router;