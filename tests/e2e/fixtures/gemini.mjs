import { createServer } from "node:http";

createServer(async (request, response) => {
  if (request.url === "/health") return response.writeHead(200).end();
  if (request.url !== "/v1/models/gemini-3.1-flash-lite:generateContent" || request.method !== "POST" ||
    request.headers["x-goog-api-key"] !== "synthetic-gemini-key") {
    return response.writeHead(404).end();
  }

  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    const { contents, generationConfig } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const { katalog, izabraniId, planIshrane, smernica } = JSON.parse(contents[0].parts[0].text);
    if (generationConfig.responseMimeType !== "application/json" ||
      (planIshrane !== undefined && planIshrane !== "Sintetički plan\nPovrće za ručak.")) {
      return response.writeHead(400).end();
    }
    const yogurt = katalog.find(food => food.name === "Jogurt");
    const potato = katalog.find(food => food.name === "Krompir");
    if (!yogurt || !potato || !izabraniId.includes(yogurt.id)) return response.writeHead(400).end();
    if (smernica === "Sintetički Gemini limit") {
      return response.writeHead(429, { "content-type": "application/json" }).end(JSON.stringify({
        error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Synthetic quota limit" },
      }));
    }
    const result = smernica === "Samo čokoladno mleko za slani ručak" ? {
      status: "clarification", name: null, foodIds: [], note: null, message: "Da li je dozvoljen krompir?",
    } : {
      status: "suggestion", name: "Krompir sa jogurtom", foodIds: [potato.id, yogurt.id],
      note: "Ispecite krompir sa malo bibera. Prelijte ga jogurtom.", message: null,
    };
    return response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      candidates: [{ finishReason: "STOP", content: { role: "model", parts: [{ text: JSON.stringify(result) }] } }],
    }));
  } catch {
    return response.writeHead(400).end();
  }
}).listen(3101, "127.0.0.1");
