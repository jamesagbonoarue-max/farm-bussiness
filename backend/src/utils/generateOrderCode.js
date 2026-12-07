import { randomBytes } from "node:crypto";

export default function generateOrderCode() {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const suffix = randomBytes(5).toString("hex").toUpperCase();
  return `HH-${date}-${suffix}`;
}
