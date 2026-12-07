import mongoose from "mongoose";
import Livestock from "../models/livestock.js";
import Order from "../models/order.js";
import Settings from "../models/settings.js";
import buildWhatsAppUrl from "../utils/buildWhatsAppUrl.js";
import generateOrderCode from "../utils/generateOrderCode.js";

const ORDER_STATUSES = new Set(["pending", "confirmed", "completed", "cancelled"]);
const ALLOWED_STATUS_CHANGES = {
  pending: new Set(["confirmed"]),
  confirmed: new Set(["completed"]),
  completed: new Set(),
  cancelled: new Set(),
};
const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 20;

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseDate(value, fieldName, endOfDay = false) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${fieldName} must be a valid ISO date`);
  }
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || (dateOnly && date.toISOString().slice(0, 10) !== value)) {
    throw new Error(`${fieldName} must be a valid ISO date`);
  }
  if (endOfDay && dateOnly) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function decodeCursor(cursor) {
  if (cursor === undefined) return undefined;
  if (typeof cursor !== "string" || cursor.length > 256 || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw new Error("Invalid order cursor");
  }
  let value;
  try {
    value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new Error("Invalid order cursor");
  }
  if (
    !value ||
    typeof value.id !== "string" ||
    !isValidId(value.id) ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(new Date(value.createdAt).getTime())
  ) {
    throw new Error("Invalid order cursor");
  }
  return { id: new mongoose.Types.ObjectId(value.id), createdAt: new Date(value.createdAt) };
}

function encodeCursor(order) {
  return Buffer.from(
    JSON.stringify({ id: String(order._id), createdAt: order.createdAt.toISOString() }),
  ).toString("base64url");
}

function sendOrderError(res, error, action) {
  if (error.message.startsWith("Invalid order cursor") || error.message.includes("must be a valid ISO date")) {
    return res.status(400).json({ message: error.message });
  }
  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({ message: "Invalid order data" });
  }
  console.error(`Order ${action} failed (${error.name})`);
  return res.status(500).json({ message: `Unable to ${action}` });
}

export const createOrder = async (req, res) => {
  try {
    const { items, phone, deliveryAddress, notes = "" } = req.body;
    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      typeof phone !== "string" ||
      !phone.trim() ||
      typeof deliveryAddress !== "string" ||
      !deliveryAddress.trim()
    ) {
      return res.status(400).json({
        message: "Add at least one item, a phone number, and a delivery address",
      });
    }

    const quantities = new Map();
    for (const item of items) {
      const id = String(item?.livestockId || "");
      const quantity = Number(item?.quantity);
      if (!mongoose.Types.ObjectId.isValid(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        return res.status(400).json({ message: "One or more order items are invalid" });
      }
      quantities.set(id, (quantities.get(id) || 0) + quantity);
      if (quantities.get(id) > 99) {
        return res.status(400).json({ message: "An item quantity cannot exceed 99" });
      }
    }

    const livestock = await Livestock.find({
      _id: { $in: [...quantities.keys()] },
      available: true,
    }).select("name type price image");
    if (livestock.length !== quantities.size) {
      return res.status(409).json({ message: "Some selected livestock is no longer available" });
    }

    const settings = await Settings.findOne({})
      .sort({ updatedAt: -1 })
      .select("whatsappNumber deliveryFee bankName accountName bankAccount");
    if (!settings?.whatsappNumber) {
      return res.status(503).json({ message: "The farm has not configured its WhatsApp contact yet" });
    }

    const orderItems = livestock.map((animal) => {
      const quantity = quantities.get(String(animal._id));
      const unitPriceCents = Math.round(Number(animal.price) * 100);
      return {
        livestock: animal._id,
        name: animal.name,
        type: animal.type,
        image: animal.image,
        unitPrice: unitPriceCents / 100,
        quantity,
        lineTotal: (unitPriceCents * quantity) / 100,
      };
    });
    const subtotalCents = orderItems.reduce(
      (sum, item) => sum + Math.round(item.lineTotal * 100),
      0,
    );
    const deliveryFeeCents = Math.max(0, Math.round(Number(settings.deliveryFee || 0) * 100));
    const totalCents = subtotalCents + deliveryFeeCents;
    const orderCode = generateOrderCode();
    const summary = orderItems
      .map((item) => `${item.quantity} x ${item.name} — ₦${item.lineTotal.toFixed(2)}`)
      .join("\n");
    const message = [
      `Hello, I would like to confirm order ${orderCode}.`,
      "",
      summary,
      "",
      `Subtotal: ₦${(subtotalCents / 100).toFixed(2)}`,
      `Delivery: ₦${(deliveryFeeCents / 100).toFixed(2)}`,
      `Total: ₦${(totalCents / 100).toFixed(2)}`,
      `Name: ${req.user.name}`,
      `Phone: ${phone.trim()}`,
      `Delivery address: ${deliveryAddress.trim()}`,
      notes ? `Notes: ${String(notes).trim()}` : "",
    ].filter(Boolean).join("\n");
    let whatsappUrl;
    try {
      whatsappUrl = buildWhatsAppUrl(settings.whatsappNumber, message);
    } catch {
      return res.status(503).json({
        message: "Set the farm WhatsApp number in international format before accepting orders",
      });
    }
    const order = await Order.create({
      orderCode,
      user: req.user._id,
      customerName: req.user.name,
      customerEmail: req.user.email,
      customerPhone: phone.trim(),
      deliveryAddress: deliveryAddress.trim(),
      notes: String(notes).trim(),
      items: orderItems,
      subtotal: subtotalCents / 100,
      deliveryFee: deliveryFeeCents / 100,
      paymentInstructions: {
        bankName: settings.bankName || "",
        accountName: settings.accountName || "",
        bankAccount: settings.bankAccount || "",
      },
      total: totalCents / 100,
    });

    return res.status(201).json({
      order,
      whatsappUrl,
    });
  } catch (error) {
    return sendOrderError(res, error, "create order");
  }
};

export const getMyOrders = async (req, res) => {
  try {
    const limitValue = req.query.limit === undefined ? DEFAULT_PAGE_SIZE : Number(req.query.limit);
    if (!Number.isInteger(limitValue) || limitValue < 1) {
      return res.status(400).json({ message: "limit must be a positive integer" });
    }

    const limit = Math.min(limitValue, MAX_PAGE_SIZE);
    const cursor = decodeCursor(req.query.cursor);
    const filter = { user: req.user._id };
    if (cursor) {
      filter.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ];
    }

    const results = await Order.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .select(
        "orderCode customerPhone deliveryAddress notes items subtotal deliveryFee paymentInstructions total isPaid paidAt paymentReference status createdAt updatedAt",
      )
      .lean();
    const hasMore = results.length > limit;
    const orders = hasMore ? results.slice(0, limit) : results;

    return res.status(200).json({
      items: orders,
      pageInfo: {
        limit,
        hasMore,
        nextCursor: hasMore ? encodeCursor(orders[orders.length - 1]) : null,
      },
    });
  } catch (error) {
    return sendOrderError(res, error, "load customer orders");
  }
};

export const getDashboard = async (_req, res) => {
  try {
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setUTCHours(0, 0, 0, 0);
    const startOfLast30Days = new Date(now);
    startOfLast30Days.setUTCDate(startOfLast30Days.getUTCDate() - 30);

    const [totalOrders, todayOrders, statusMetrics, recentOrders] = await Promise.all([
      Order.estimatedDocumentCount(),
      Order.countDocuments({ createdAt: { $gte: startOfToday } }),
      Order.aggregate([
        { $match: { createdAt: { $gte: startOfLast30Days } } },
        {
          $group: {
            _id: "$status",
            orders: { $sum: 1 },
            paidOrders: { $sum: { $cond: [{ $eq: ["$isPaid", true] }, 1, 0] } },
            paidRevenue: {
              $sum: { $cond: [{ $eq: ["$isPaid", true] }, "$total", 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Order.find()
        .sort({ createdAt: -1, _id: -1 })
        .limit(5)
        .select("orderCode customerName customerEmail total status isPaid createdAt")
        .lean(),
    ]);

    const ordersByStatus = Object.fromEntries(
      statusMetrics.map(({ _id, orders }) => [_id, orders]),
    );
    const last30Days = statusMetrics.reduce(
      (summary, row) => ({
        orders: summary.orders + row.orders,
        paidOrders: summary.paidOrders + row.paidOrders,
        paidRevenue: summary.paidRevenue + row.paidRevenue,
      }),
      { orders: 0, paidOrders: 0, paidRevenue: 0 },
    );

    return res.status(200).json({
      totalOrders,
      totalOrdersIsEstimate: true,
      todayOrders,
      last30Days: {
        ...last30Days,
        paidRevenue: Math.round(last30Days.paidRevenue * 100) / 100,
        ordersByStatus,
      },
      recentOrders,
    });
  } catch (error) {
    return sendOrderError(res, error, "load order dashboard");
  }
};

export const getAllOrders = async (req, res) => {
  try {
    const limitValue = req.query.limit === undefined ? DEFAULT_PAGE_SIZE : Number(req.query.limit);
    if (!Number.isInteger(limitValue) || limitValue < 1) {
      return res.status(400).json({ message: "limit must be a positive integer" });
    }
    const limit = Math.min(limitValue, MAX_PAGE_SIZE);
    const cursor = decodeCursor(req.query.cursor);
    const filters = [];
    const { status, paid, search } = req.query;

    if (status !== undefined) {
      if (typeof status !== "string" || !ORDER_STATUSES.has(status)) {
        return res.status(400).json({ message: "Invalid order status filter" });
      }
      filters.push({ status });
    }
    if (paid !== undefined) {
      if (paid !== "true" && paid !== "false") {
        return res.status(400).json({ message: "paid must be true or false" });
      }
      filters.push(paid === "true" ? { isPaid: true } : { isPaid: { $ne: true } });
    }
    if (search !== undefined) {
      if (typeof search !== "string" || search.length > 100) {
        return res.status(400).json({ message: "search must be at most 100 characters" });
      }
      const term = search.trim();
      if (term) {
        const escaped = escapeRegex(term);
        filters.push({
          $or: [
            { orderCode: new RegExp(`^${escaped.toUpperCase()}`) },
            { customerEmail: new RegExp(`^${escaped.toLowerCase()}`) },
          ],
        });
      }
    }

    const from = parseDate(req.query.from, "from");
    const to = parseDate(req.query.to, "to", true);
    if (from && to && from >= to) {
      return res.status(400).json({ message: "from must be earlier than to" });
    }
    if (from || to) {
      const createdAt = {};
      if (from) createdAt.$gte = from;
      if (to) createdAt.$lt = to;
      filters.push({ createdAt });
    }
    if (cursor) {
      filters.push({
        $or: [
          { createdAt: { $lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
        ],
      });
    }

    const query = filters.length ? { $and: filters } : {};
    const results = await Order.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .select(
        "orderCode user customerName customerEmail customerPhone deliveryAddress notes items subtotal deliveryFee paymentInstructions total isPaid paidAt paymentReference status createdAt updatedAt",
      )
      .lean();
    const hasMore = results.length > limit;
    const orders = hasMore ? results.slice(0, limit) : results;

    return res.status(200).json({
      items: orders,
      pageInfo: {
        limit,
        hasMore,
        nextCursor: hasMore ? encodeCursor(orders[orders.length - 1]) : null,
      },
    });
  } catch (error) {
    return sendOrderError(res, error, "get orders");
  }
};

export const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    if (!isValidId(id)) return res.status(400).json({ message: "Invalid order id" });
    if (typeof status !== "string" || !ORDER_STATUSES.has(status) || status === "cancelled") {
      return res.status(400).json({ message: "Use a valid next status; cancel orders through the cancel action" });
    }

    const existing = await Order.findById(id).lean();
    if (!existing) return res.status(404).json({ message: "Order not found" });
    if (status === "confirmed" && !existing.isPaid) {
      return res.status(409).json({ message: "Verify payment before approving this order" });
    }
    if (!ALLOWED_STATUS_CHANGES[existing.status]?.has(status)) {
      return res.status(409).json({ message: `Order cannot move from ${existing.status} to ${status}` });
    }
    const order = await Order.findOneAndUpdate(
      {
        _id: id,
        status: existing.status,
      },
      { $set: { status } },
      { new: true, runValidators: true },
    ).lean();
    if (!order) return res.status(409).json({ message: "Order changed; refresh and try again" });
    return res.status(200).json({ order });
  } catch (error) {
    return sendOrderError(res, error, "update order status");
  }
};

export const markPaymentVerified = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: "Invalid order id" });

    const paymentReference = typeof req.body?.paymentReference === "string"
      ? req.body.paymentReference.trim()
      : "";
    if (paymentReference.length > 120) {
      return res.status(400).json({ message: "paymentReference must be at most 120 characters" });
    }

    const existing = await Order.findById(id).lean();
    if (!existing) return res.status(404).json({ message: "Order not found" });
    if (existing.status === "cancelled" || existing.status === "completed") {
      return res.status(409).json({ message: `Payment cannot be verified for a ${existing.status} order` });
    }
    if (existing.isPaid) {
      return res.status(200).json({ order: existing });
    }

    const order = await Order.findOneAndUpdate(
      { _id: id, isPaid: { $ne: true }, status: { $in: ["pending", "confirmed"] } },
      {
        $set: {
          isPaid: true,
          paidAt: new Date(),
          paymentReference,
        },
      },
      { new: true, runValidators: true },
    ).lean();
    if (!order) return res.status(409).json({ message: "Order changed; refresh and try again" });
    return res.status(200).json({ order });
  } catch (error) {
    return sendOrderError(res, error, "verify payment");
  }
};

export const cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: "Invalid order id" });

    const existing = await Order.findById(id).lean();
    if (!existing) return res.status(404).json({ message: "Order not found" });
    if (existing.isPaid) {
      return res.status(409).json({ message: "Paid orders cannot be cancelled until a refund is handled" });
    }
    if (!["pending", "confirmed"].includes(existing.status)) {
      return res.status(409).json({ message: `A ${existing.status} order cannot be cancelled` });
    }

    const order = await Order.findOneAndUpdate(
      { _id: id, status: existing.status, isPaid: { $ne: true } },
      { $set: { status: "cancelled" } },
      { new: true, runValidators: true },
    ).lean();
    if (!order) return res.status(409).json({ message: "Order changed; refresh and try again" });
    return res.status(200).json({ order });
  } catch (error) {
    return sendOrderError(res, error, "cancel order");
  }
};
