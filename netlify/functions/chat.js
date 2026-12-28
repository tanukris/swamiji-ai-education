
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

  if (!gasUrl) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "SWAMIJI_GAS_URL is not configured in Netlify."
      })
    };
  }

  try {
    const data = JSON.parse(event.body || "{}");

    if (!Array.isArray(data.messages) || !data.messages.length) {
      return {
        statusCode: 400,
        body: JSON.stringify({
          error: "Please provide a message."
        })
      };
    }

    const response = await fetch(gasUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messages: data.messages
      }),
      redirect: "follow"
    });

    const responseText = await response.text();

    let result;

    try {
      result = JSON.parse(responseText);
    } catch (error) {
      throw new Error(
        "Google Apps Script returned an invalid response. Check doPost deployment."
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
