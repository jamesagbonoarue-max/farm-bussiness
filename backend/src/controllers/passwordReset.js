import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import User from "../models/user.js";
import sendPasswordResetEmail from "../utils/sendPasswordResetEmail.js";

const CODE_LIFETIME_MS = 10 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;

function hashResetCode(code) {
  const secret = process.env.JSON_WEB_TOKEN;
  if (!secret) {
    throw new Error("JSON_WEB_TOKEN must be configured to secure reset codes");
  }
  return createHmac("sha256", secret).update(code).digest("hex");
}

function matchesCode(submittedCode, storedHash) {
  if (!storedHash) return false;
  const submittedHash = Buffer.from(hashResetCode(submittedCode), "hex");
  const expectedHash = Buffer.from(storedHash, "hex");
  return submittedHash.length === expectedHash.length && timingSafeEqual(submittedHash, expectedHash);
}

function normalizedEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export const requestPasswordReset = async (req, res) => {
  const email = normalizedEmail(req.body.email);

  try {
    const user = await User.findOne({ email: new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") })
      .select("+resetCodeHash +resetCodeExpiresAt +resetCodeAttempts");

    if (!user) {
      return res.status(200).json({ message: "If an account matches those details, a reset code will be emailed shortly." });
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    user.resetCodeHash = hashResetCode(code);
    user.resetCodeExpiresAt = new Date(Date.now() + CODE_LIFETIME_MS);
    user.resetCodeAttempts = 0;
    await user.save();

    try {
      await sendPasswordResetEmail(user.email, code, user.name);
    } catch (error) {
      user.resetCodeHash = undefined;
      user.resetCodeExpiresAt = undefined;
      user.resetCodeAttempts = 0;
      await user.save();
      console.error("Password reset email delivery failed:", error);
      return res.status(503).json({ message: "We couldn’t send your reset email right now. Please try again later." });
    }

    return res.status(200).json({ message: "If an account matches those details, a reset code will be emailed shortly." });
  } catch (error) {
    console.error("Password reset request failed:", error);
    return res.status(500).json({ message: "Unable to start password reset. Please try again later." });
  }
};

export const resetPassword = async (req, res) => {
  const email = normalizedEmail(req.body.email);
  const { code, password } = req.body;

  try {
    const user = await User.findOne({ email: new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") })
      .select("+resetCodeHash +resetCodeExpiresAt +resetCodeAttempts +password");

    if (!user || !user.resetCodeHash || !user.resetCodeExpiresAt || user.resetCodeExpiresAt <= new Date()) {
      return res.status(400).json({ message: "That code is invalid or expired. Request a new code and try again." });
    }

    if (user.resetCodeAttempts >= MAX_CODE_ATTEMPTS) {
      user.resetCodeHash = undefined;
      user.resetCodeExpiresAt = undefined;
      user.resetCodeAttempts = 0;
      await user.save();
      return res.status(429).json({ message: "Too many incorrect codes. Request a new code to continue." });
    }

    if (!matchesCode(code, user.resetCodeHash)) {
      user.resetCodeAttempts += 1;
      if (user.resetCodeAttempts >= MAX_CODE_ATTEMPTS) {
        user.resetCodeHash = undefined;
        user.resetCodeExpiresAt = undefined;
        user.resetCodeAttempts = 0;
      }
      await user.save();
      return res.status(400).json({ message: "That code is invalid or expired. Request a new code and try again." });
    }

    user.password = password;
    user.resetCodeHash = undefined;
    user.resetCodeExpiresAt = undefined;
    user.resetCodeAttempts = 0;
    await user.save();

    return res.status(200).json({ message: "Your password has been reset. You can now sign in." });
  } catch (error) {
    console.error("Password reset failed:", error);
    return res.status(500).json({ message: "Unable to reset your password. Please try again later." });
  }
};
