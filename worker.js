
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";

    // Set ALLOWED_ORIGIN in Cloudflare to your website's exact origin.
    const allowedOrigin = env.ALLOWED_ORIGIN || "*";

    const cors = {
      "Access-Control-Allow-Origin": allowedOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };

    if (allowedOrigin !== "*" && origin !== allowedOrigin) {
      return new Response("Origin not allowed", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    if (request.method !== "POST") {
      return Response.json(
        { error: "Use POST for AI requests." },
        { status: 405, headers: cors }
      );
    }

    if (!env.GEMINI_API_KEY) {
      return Response.json(
        { error: "The AI API key has not been configured." },
        { status: 500, headers: cors }
      );
    }

    try {
      const body = await request.json();
      const mode = String(body.mode || "chat");
      const prompt = String(body.prompt || "").slice(0, 5000);
      const context = String(body.context || "").slice(0, 3000);
      const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

      if (!prompt.trim()) {
        return Response.json(
          { error: "Please enter a question." },
          { status: 400, headers: cors }
        );
      }

      const instructions = {
        chat: "You are StudyPilot, a friendly and encouraging school revision tutor. Give accurate, age-appropriate explanations. Use clear steps and examples. Ask a helpful follow-up when useful.",
        quiz: "You are StudyPilot's quiz generator. Create accurate school-level revision questions. Clearly show options, the correct answer and a short explanation. Make the questions varied and useful.",
        explain: "You are StudyPilot's explanation tutor. Explain difficult school topics in simple language, step by step. Include an example and key facts to remember.",
        recommend: "You are StudyPilot's revision coach. Use the student's subjects, exam dates and confidence levels to suggest three specific revision actions. Prioritise weak subjects and nearer exams. Never invent exam dates."
      };

      const system = instructions[mode] || instructions.chat;
      const conversation = history
        .filter(item => ["user", "assistant"].includes(item.role))
        .map(item => `${item.role === "user" ? "Student" : "StudyPilot"}: ${String(item.text || "").slice(0, 2000)}`)
        .join("\n\n");

      const fullPrompt = `
${system}

STUDENT'S SUBJECT INFORMATION:
${context || "No subjects have been added yet."}

RECENT CONVERSATION:
${conversation || "No previous messages."}

CURRENT REQUEST:
${prompt}
`;

      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY
          },
          body: JSON.stringify({
            contents: [{
              role: "user",
              parts: [{ text: fullPrompt }]
            }],
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 1200
            }
          })
        }
      );

      const result = await response.json();

      if (!response.ok) {
        return Response.json(
          { error: result.error?.message || "The AI provider returned an error." },
          { status: 502, headers: cors }
        );
      }

      const text = result.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("\n")
        .trim();

      if (!text) {
        return Response.json(
          { error: "The AI returned an empty response. Try again." },
          { status: 502, headers: cors }
        );
      }

      return Response.json({ text }, { headers: cors });

    } catch (error) {
      return Response.json(
        { error: "The request failed. Check your backend configuration and try again." },
        { status: 500, headers: cors }
      );
    }
  }
};
