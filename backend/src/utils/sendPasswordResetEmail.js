const sendPasswordResetEmail = async (email, code, name) => {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM_EMAIL;
  const senderName = process.env.EMAIL_FROM || "Summerlight Global Enterprises";

  if (!apiKey || !senderEmail) {
    throw new Error("Brevo email configuration is missing");
  }

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": apiKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email, name }],
      subject: "Your Summerlight Global Enterprises password reset code",
      htmlContent: `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background:#f5f4ed;font-family:Arial,sans-serif;color:#344031">
    <table role="presentation" style="width:100%;max-width:560px;margin:0 auto;border-collapse:collapse;background:#fbfaf6">
      <tr><td style="padding:32px 36px 12px;color:#59694d;font-size:13px;font-weight:bold;letter-spacing:2px">SUMMERLIGHT GLOBAL ENTERPRISES</td></tr>
      <tr><td style="padding:12px 36px 8px;font-size:25px;font-weight:bold">Reset your password</td></tr>
      <tr><td style="padding:0 36px 22px;color:#72796f;font-size:15px;line-height:1.6">Hello ${escapeHtml(name)}, use the secure code below to reset your password. It expires in 10 minutes.</td></tr>
      <tr><td style="padding:0 36px 24px"><div style="padding:18px;text-align:center;background:#edf0e7;color:#293d2d;font-size:32px;font-weight:bold;letter-spacing:10px">${code}</div></td></tr>
      <tr><td style="padding:0 36px 32px;color:#85897e;font-size:13px;line-height:1.6">If you didn’t request a reset, you can safely ignore this email. Your password won’t change unless this code is used.</td></tr>
    </table>
  </body>
</html>`,
      textContent: `Hello ${name}, your Summerlight Global Enterprises password reset code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Brevo rejected the password reset email: ${response.status} ${details}`);
  }
};

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export default sendPasswordResetEmail;
