
exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({
        error: "Method not allowed"
      })
    };
  }

  const gasUrl = process.env.SWAMIJI_GAS_URL;
  const backendSecret = process.env.SWAMIJI_BACKEND_SECRET;

  if (!gasUrl || !backendSecret) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "Backend configuration is incomplete."
      })
    };
  }

  try {
    const data = JSON.parse(event.body || "{}");

    if (
      !Array.isArray(data.messages) ||
      data.messages.length === 0 ||
      data.messages.length > 12
    ) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          error: "Invalid message request."
        })
      };
    }

    const messages = data.messages.map(function (message) {
      if (
        !message ||
        !["user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" ||
        message.content.length > 6000
      ) {
        throw new Error("Invalid message format.");
      }

      return {
        role: message.role,
        content: message.content
      };
    });

    const response = await fetch(gasUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messages: messages,
        backendSecret: backendSecret
      }),
      redirect: "follow"
    });

    const responseText = await response.text();

    let result;

    try {
      result = JSON.parse(responseText);
    } catch (error) {
      throw new Error(
        "Google Apps Script returned an invalid response."
      );
    }

    if (!response.ok || result.error) {
      throw new Error(
        result.error || "Google Apps Script request failed."
      );
    }

    if (!result.reply) {
      throw new Error("SWAMIJI returned an empty reply.");
    }

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        reply: result.reply
      })
    };

  } catch (error) {
    return {
      statusCode: 502,
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        error: error.message || "Backend connection failed."
      })
    };
  }
};

