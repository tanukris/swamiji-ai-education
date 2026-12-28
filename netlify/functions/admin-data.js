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
function getSession(event) {
  const secret = process.env.SWAMIJI_SESSION_SECRET;
  if (!secret) return null;
  const raw = (event.headers && (event.headers.cookie || event.headers.Cookie)) || "";
  const item = raw.split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE + "="));
  if (!item) return null;
  try {
    const [payload, signature] = item.slice(COOKIE.length + 1).split(".");
    if (!payload || !signature || !safeEqual(sign(payload, secret), signature)) return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data.email !== ADMIN_EMAIL || !Number.isFinite(data.exp) || data.exp <= Date.now()) return null;
    return data;
  } catch (_) { return null; }
}

exports.handler = async function(event) {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (event.httpMethod !== "GET") return { statusCode: 405, headers: { ...headers, Allow: "GET" }, body: JSON.stringify({ error: "Method not allowed" }) };
  if (!getSession(event)) return { statusCode: 401, headers, body: JSON.stringify({ error: "Unauthorised" }) };

  const gasUrl = process.env.SWAMIJI_GAS_URL;
  const backendSecret = process.env.SWAMIJI_BACKEND_SECRET;
  if (!gasUrl || !backendSecret) return { statusCode: 500, headers, body: JSON.stringify({ error: "Admin backend is not configured." }) };

  try {
    const response = await fetch(gasUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "admin.list", adminEmail: ADMIN_EMAIL, backendSecret }),
      redirect: "follow"
    });
    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); } catch (_) { throw new Error("Apps Script returned an unreadable response."); }
    if (!response.ok || data.error) throw new Error(data.error || "Apps Script admin request failed.");
    return { statusCode: 200, headers, body: JSON.stringify(data) };
  } catch (error) {
    return { statusCode: 502, headers, body: JSON.stringify({ error: error.message || "Admin data request failed." }) };
  }
};
