exports.handler = async function (event) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: { ...headers, "Allow": "POST" },
      body: JSON.stringify({ error: "Method not allowed" })
    };
  }

  return {
    statusCode: 200,
    headers: {
      ...headers,
      "Set-Cookie": "swamiji_admin_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"
    },
    body: JSON.stringify({ signedOut: true })
  };
};