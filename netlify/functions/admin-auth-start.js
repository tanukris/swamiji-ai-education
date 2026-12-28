const crypto = require("crypto");
const COOKIE = "swamiji_admin_oauth_state";
const REDIRECT_URI = "https://rad-basbousa-ce74aa.netlify.app/.netlify/functions/admin-auth-callback";
function sign(value, secret) { return crypto.createHmac("sha256", secret).update(value).digest("base64url"); }
exports.handler = async function () {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.SWAMIJI_SESSION_SECRET;
  if (!clientId || !secret) return { statusCode: 500, body: "Admin sign-in is not configured." };
  const state = crypto.randomBytes(32).toString("base64url");
  const stateCookie = state + "." + sign(state, secret);
  const params = new URLSearchParams({
    client_id: clientId, redirect_uri: REDIRECT_URI, response_type: "code",
    scope: "openid email", state, prompt: "select_account"
  });
  return {
    statusCode: 302,
    headers: {
      Location: "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString(),
      "Set-Cookie": COOKIE + "=" + stateCookie + "; Path=/.netlify/functions/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"
    },
    body: ""
  };
};