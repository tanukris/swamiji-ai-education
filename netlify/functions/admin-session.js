const crypto = require("crypto");
const COOKIE = "swamiji_admin_session";
const ADMIN_EMAIL = "upsandka@gmail.com";

function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

exports.handler = async function(event) {
  const secret = process.env.SWAMIJI_SESSION_SECRET;
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (!secret) return { statusCode: 500, headers, body: JSON.stringify({ error: "Session service is not configured." }) };

  const raw = event.headers.cookie || event.headers.Cookie || "";
  const item = raw.split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE + "="));
  if (!item) return { statusCode: 200, headers, body: JSON.stringify({ authenticated: false }) };

  try {
    const [payload, signature] = item.slice(COOKIE.length + 1).split(".");
    if (!payload || !signature || !safeEqual(sign(payload, secret), signature)) throw new Error("Invalid signature");
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data.email !== ADMIN_EMAIL || !Number.isFinite(data.exp) || data.exp <= Date.now()) throw new Error("Invalid session");
    return { statusCode: 200, headers, body: JSON.stringify({ authenticated: true, email: ADMIN_EMAIL, expiresAt: data.exp }) };
  } catch (error) {
    return { statusCode: 200, headers, body: JSON.stringify({ authenticated: false }) };
  }
};
