export default function buildWhatsAppUrl(phoneNumber, message) {
  const digits = String(phoneNumber || "").replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) {
    throw new Error("A valid international WhatsApp number is required");
  }

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
