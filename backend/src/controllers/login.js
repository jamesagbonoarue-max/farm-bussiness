import User from "../models/user.js";
import generatetoken from "../utils/generatetoken.js";

const invalidCredentialsMessage =
  "Email or password is incorrect. Check that you are using the right sign-in page for this account.";

function emailLookup(email) {
  const escapedEmail = String(email || "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escapedEmail}$`, "i");
}

async function loginWithRole(req, res, role) {
  try {
    const user = await User.findOne({ email: emailLookup(req.body.email) }).select("+password");
    const passwordMatches = user && await user.matchPassword(req.body.password);

    if (!user || user.role !== role || !passwordMatches) {
      return res.status(401).json({ message: invalidCredentialsMessage });
    }

    return res.status(200).json({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      token: generatetoken(user._id),
    });
  } catch (error) {
    console.error(`${role} sign-in failed:`, error);
    return res.status(500).json({ message: "Unable to sign in right now. Please try again." });
  }
}

const loginUser = (req, res) => loginWithRole(req, res, "user");
const loginAdmin = (req, res) => loginWithRole(req, res, "admin");

export { loginUser, loginAdmin };
