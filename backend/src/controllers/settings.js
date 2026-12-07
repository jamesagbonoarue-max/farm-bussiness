import mongoose from "mongoose";
import Settings from "../models/settings.js";

const DEFAULT_SETTINGS = {
  whatsappNumber: "",
  bankAccount: "",
  accountName: "",
  bankName: "",
  deliveryFee: 0,
};

const SETTING_FIELDS = new Set(Object.keys(DEFAULT_SETTINGS));

class SettingsInputError extends Error {}

function parseSettingsInput(body, partial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new SettingsInputError("Settings must be provided as an object");
  }

  for (const key of Object.keys(body)) {
    if (!SETTING_FIELDS.has(key)) throw new SettingsInputError(`Unknown setting: ${key}`);
  }

  const settings = {};
  for (const field of ["whatsappNumber", "bankAccount", "accountName", "bankName"]) {
    if (!(field in body)) {
      if (!partial) settings[field] = DEFAULT_SETTINGS[field];
      continue;
    }
    if (typeof body[field] !== "string") throw new SettingsInputError(`${field} must be a string`);
    const value = body[field].trim();
    if (value.length > (field === "whatsappNumber" ? 32 : field === "bankAccount" ? 64 : 100)) {
      throw new SettingsInputError(`${field} is too long`);
    }
    if (field === "whatsappNumber" && value) {
      const digits = value.replace(/\D/g, "");
      if (digits.length < 8 || digits.length > 15) {
        throw new SettingsInputError("whatsappNumber must include a valid international number");
      }
    }
    settings[field] = value;
  }

  if ("deliveryFee" in body) {
    const deliveryFee = Number(body.deliveryFee);
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0 || deliveryFee > 1000000000) {
      throw new SettingsInputError("deliveryFee must be a non-negative number");
    }
    settings.deliveryFee = Math.round(deliveryFee * 100) / 100;
  } else if (!partial) {
    settings.deliveryFee = DEFAULT_SETTINGS.deliveryFee;
  }

  if (partial && Object.keys(settings).length === 0) {
    throw new SettingsInputError("Provide at least one setting to update");
  }
  return settings;
}

function sendSettingsError(res, error, action) {
  if (error instanceof SettingsInputError) {
    return res.status(400).json({ message: error.message });
  }
  console.error(`Settings ${action} failed (${error.name})`);
  return res.status(500).json({ message: `Unable to ${action}` });
}

export const createSetting = async (req, res) => {
  try {
    const existing = await Settings.findOne({}).select("_id").lean();
    if (existing) return res.status(409).json({ message: "Farm settings already exist; update them instead" });

    const settings = await Settings.create(parseSettingsInput(req.body));
    return res.status(201).json({ settings });
  } catch (error) {
    return sendSettingsError(res, error, "create farm settings");
  }
};

export const getSettings = async (_req, res) => {
  try {
    const settings = await Settings.findOne({})
      .sort({ updatedAt: -1 })
      .lean();
    return res.status(200).json({ settings: settings || { ...DEFAULT_SETTINGS } });
  } catch (error) {
    return sendSettingsError(res, error, "load farm settings");
  }
};

export const getPublicSettings = async (_req, res) => {
  try {
    const settings = await Settings.findOne({})
      .sort({ updatedAt: -1 })
      .select("whatsappNumber bankAccount accountName bankName deliveryFee")
      .lean();
    return res.status(200).json({
      settings: settings
        ? {
            whatsappNumber: settings.whatsappNumber,
            bankAccount: settings.bankAccount,
            accountName: settings.accountName,
            bankName: settings.bankName,
            deliveryFee: settings.deliveryFee,
          }
        : { ...DEFAULT_SETTINGS },
    });
  } catch (error) {
    return sendSettingsError(res, error, "load public farm settings");
  }
};

export const updateSettings = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid settings id" });
    }

    const settings = await Settings.findByIdAndUpdate(
      id,
      { $set: parseSettingsInput(req.body, true) },
      { new: true, runValidators: true },
    ).lean();
    if (!settings) return res.status(404).json({ message: "Farm settings not found" });
    return res.status(200).json({ settings });
  } catch (error) {
    return sendSettingsError(res, error, "update farm settings");
  }
};
