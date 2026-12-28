const crypto = require("crypto");
const STATE_COOKIE = "swamiji_admin_oauth_state";
const SESSION_COOKIE = "swamiji_admin_session";
const ADMIN_EMAIL = "upsandka@gmail.com";
const REDIRECT_URI = "https://rad-basbousa-ce74aa.netlify.app/.netlify/functions/admin-auth-callback";

function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function parseCookies(header) {
  return Object.fromEntries(String(header || "").split(";").map(v => v.trim()).filter(Boolean).map(v => {
    const i = v.indexOf("=");
    return i < 0 ? [v, ""] : [v.slice(0, i), v.slice(i + 1)];
  }));
}
function redirect(path, cookies = []) {
  // Netlify requires multiple Set-Cookie values in multiValueHeaders,
  // not an array inside the ordinary headers object.
  return {
    statusCode: 302,
    headers: { Location: path },
    multiValueHeaders: { "Set-Cookie": cookies },
    body: ""
  };
}
const clearState = STATE_COOKIE + "=; Path=/.netlify/functions/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";

exports.handler = async function(event) {
  const q = event.queryStringParameters || {};
  const secret = process.env.SWAMIJI_SESSION_SECRET;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (q.error) return redirect("/admin/?error=google_signin_cancelled", [clearState]);
  if (!q.code || !q.state) return redirect("/admin/?error=google_auth_failed", [clearState]);
  if (!secret || !clientId || !clientSecret) {
    return { statusCode: 500, body: "Admin sign-in is not configured." };
  }

  const saved = parseCookies(event.headers.cookie || event.headers.Cookie)[STATE_COOKIE] || "";
  const [savedState, savedSignature] = saved.split(".");
  if (!savedState || !savedSignature || !safeEqual(q.state, savedState) ||
      !safeEqual(sign(savedState, secret), savedSignature)) {
    return redirect("/admin/?error=invalid_oauth_state", [clearState]);
  }

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: q.code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: REDIRECT_URI,
        grant_type: "authorization_code"
      })
    });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok || !tokens.id_token) throw new Error("Missing Google ID token");

    const verifyResponse = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(tokens.id_token));
    const claims = await verifyResponse.json();
    const now = Math.floor(Date.now() / 1000);
    if (!verifyResponse.ok || claims.aud !== clientId ||
        !["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) ||
        Number(claims.exp) <= now || claims.email_verified !== "true" ||
        !claims.email || claims.email.toLowerCase() !== ADMIN_EMAIL) {
      return redirect("/admin/?error=not_authorized", [clearState]);
    }

    const payload = Buffer.from(JSON.stringify({
      email: ADMIN_EMAIL,
      exp: Date.now() + 4 * 60 * 60 * 1000
    })).toString("base64url");
    const session = payload + "." + sign(payload, secret);
    const sessionCookie = SESSION_COOKIE + "=" + session +
      "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=14400";
    return redirect("/admin/", [clearState, sessionCookie]);
  } catch (error) {
    return redirect("/admin/?error=google_auth_failed", [clearState]);
  }
};
