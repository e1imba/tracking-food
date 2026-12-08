import { createServer } from "node:http";

createServer(async (request, response) => {
  if (request.url === "/health") return response.writeHead(200).end();
  if (request.url !== "/v1/responses" || request.method !== "POST" ||
    request.headers.authorization !== "Bearer synthetic-openai-key") {
    return response.writeHead(404).end();
  }

  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    const { input, model, store } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const { katalog, izabraniId, planIshrane, smernica } = JSON.parse(input);
    if (model !== "synthetic-structured-model" || store !== false ||
      (planIshrane !== undefined && planIshrane !== "Sintetički plan\nPovrće za ručak.")) {
      return response.writeHead(400).end();
    }
    const yogurt = katalog.find(food => food.name === "Jogurt");
    const potato = katalog.find(food => food.name === "Krompir");
    if (!yogurt || !potato || !izabraniId.includes(yogurt.id)) return response.writeHead(400).end();
    const result = smernica === "Samo čokoladno mleko za slani ručak" ? {
      status: "clarification", name: null, foodIds: [], note: null, message: "Da li je dozvoljen krompir?",
    } : {
      status: "suggestion", name: "Krompir sa jogurtom", foodIds: [potato.id, yogurt.id],
      note: "Ispecite krompir sa malo bibera. Prelijte ga jogurtom.", message: null,
    };
    return response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(result) }] }],
    }));
  } catch {
    return response.writeHead(400).end();
  }
}).listen(3101, "127.0.0.1");
