const crypto = require("crypto");
const COOKIE = "swamiji_admin_session";
const ADMIN_EMAIL = "upsandka@gmail.com";
const MAX_CHUNK_BYTES = 1024 * 1024;
const ALLOWED_ORIGIN = "https://rad-basbousa-ce74aa.netlify.app";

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
function reply(statusCode, body) {
  return { statusCode, headers: { "Content-Type":"application/json", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff" }, body: JSON.stringify(body) };
}
exports.handler = async function(event) {
  if (event.httpMethod !== "POST") return reply(405, { error:"Method not allowed" });
  if (!getSession(event)) return reply(401, { error:"Unauthorised" });
  const origin = event.headers && (event.headers.origin || event.headers.Origin);
  if (origin !== ALLOWED_ORIGIN) return reply(403, { error:"Origin not allowed" });
  if (!process.env.SWAMIJI_GAS_URL || !process.env.SWAMIJI_BACKEND_SECRET) {
    return reply(500, { error:"Admin backend is not configured." });
  }
  let data;
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body || "", "base64").toString("utf8")
      : (event.body || "");
    if (Buffer.byteLength(raw, "utf8") > MAX_CHUNK_BYTES * 2) return reply(413, { error:"Upload request is too large." });
    data = JSON.parse(raw || "{}");
  } catch (_) { return reply(400, { error:"Invalid JSON request." }); }

  const action = String(data.action || "");
  const allowed = new Set(["admin.upload.init","admin.upload.chunk","admin.upload.finalize","admin.upload.pending","admin.upload.retryOcr","admin.upload.approve","admin.upload.reject"]);
  if (!allowed.has(action)) return reply(400, { error:"Unsupported upload action." });
  if (action === "admin.upload.chunk") {
    if (typeof data.chunkBase64 !== "string" || !data.chunkBase64 ||
        Buffer.byteLength(data.chunkBase64, "utf8") > Math.ceil(MAX_CHUNK_BYTES * 4 / 3) + 8) {
      return reply(413, { error:"Chunk exceeds the 1 MB limit." });
    }
    if (!/^[a-f0-9]{32}$/.test(String(data.uploadId || "")) ||
        !Number.isInteger(data.chunkIndex) || data.chunkIndex < 0) {
      return reply(400, { error:"Invalid upload chunk metadata." });
    }
  }
  try {
    const response = await fetch(process.env.SWAMIJI_GAS_URL, {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({ ...data, action, adminEmail:ADMIN_EMAIL, backendSecret:process.env.SWAMIJI_BACKEND_SECRET }),
      redirect:"follow"
    });
    const raw = await response.text();
    let result;
    try { result = JSON.parse(raw || "{}"); }
    catch (_) { throw new Error("Apps Script returned an unreadable response."); }
    if (!response.ok || result.error) return reply(502, { error:result.error || "Apps Script upload request failed." });
    return reply(200, result);
  } catch (error) {
    return reply(502, { error:error.message || "Upload request failed." });
  }
};
