import test from "node:test";
import assert from "node:assert/strict";
import { planEdit } from "../src/planner.js";

const plan = JSON.stringify({ summary: "Inserir marcador", actions: [{ type: "marker", args: { seconds: 2 } }] });
const request = {
  model: "test-model", apiKey: "test-key", prompt: "Marque 2 segundos",
  context: { duration: 10 },
  actions: {
    marker: {
      description: "Cria marcador em args.seconds",
      validate(args, context) {
        if (!Number.isFinite(args?.seconds) || args.seconds < 0 || args.seconds > context.duration) {
          throw new Error("Posição inválida.");
        }
        return { seconds: args.seconds };
      }
    }
  }
};

for (const [provider, host, header, response] of [
  ["openai", "api.openai.com", "Authorization", { choices: [{ message: { content: plan } }] }],
  ["anthropic", "api.anthropic.com", "x-api-key", { content: [{ type: "text", text: plan }] }],
  ["ollama", "127.0.0.1", null, { message: { content: plan } }]
]) {
  test(`valida plano de ${provider}`, async () => {
    const result = await planEdit({
      ...request, provider,
      fetchImpl: async (url, options) => {
        assert.equal(new URL(url).hostname, host);
        assert.equal(JSON.parse(options.body).model, request.model);
        if (header) assert.match(options.headers[header], /test-key$/);
        else assert.deepEqual(Object.keys(options.headers), ["Content-Type"]);
        return Response.json(response);
      }
    });
    assert.deepEqual(result, JSON.parse(plan));
  });
}

test("rejeita ações fora do catálogo e posições fora da sequência", async () => {
  for (const [content, error] of [
    [plan.replace('"marker"', '"constructor"'), /fora do catálogo/],
    [plan.replace('"seconds":2', '"seconds":25'), /Posição inválida/]
  ]) {
    await assert.rejects(planEdit({
      ...request, provider: "ollama",
      fetchImpl: async () => Response.json({ message: { content } })
    }), error);
  }
});
