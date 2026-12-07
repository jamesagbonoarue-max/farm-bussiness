import express from "express";
import {
  cancelOrder,
  createOrder,
  getAllOrders,
  getDashboard,
  getMyOrders,
  markPaymentVerified,
  updateOrderStatus,
} from "../controllers/order.controller.js";
import { admin, customer, protectUser } from "../middlewares/authmiddleware.js";

const router = express.Router();
const adminRouter = express.Router();

router.post("/", protectUser, customer, createOrder);
router.get("/mine", protectUser, customer, getMyOrders);

adminRouter.use(protectUser, admin);
adminRouter.get("/dashboard", getDashboard);
adminRouter.get("/", getAllOrders);
adminRouter.patch("/:id/payment/verify", markPaymentVerified);
adminRouter.patch("/:id/status", updateOrderStatus);
adminRouter.patch("/:id/cancel", cancelOrder);

router.use("/admin", adminRouter);

export default router;
