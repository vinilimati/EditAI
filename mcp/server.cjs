const fs = require("fs");
const http = require("http");
const readline = require("readline");
const { sessionFile } = require("./bridge.cjs");
const { writeDiagnostic } = require("./diagnostics.cjs");
const { silenceTool, silenceStatusTool, projectTool, markerBatchTool, projectEditTool } = require("./silence-tool.cjs");
const codex = process.argv.includes("--client=codex");
const mcpLog = (event, code) => writeDiagnostic(codex ? "codex-mcp" : "claude-mcp", event, code);
mcpLog("server_started");

const markerTool = {
  name: "propor_marcador_premiere",
  description: "Solicita um marcador simples ou de intervalo na sequência ativa do Premiere. Use endSeconds para cobrir uma pausa com um único marcador. O painel aplica ou pede aprovação conforme a configuração.",
  inputSchema: {
    type: "object", additionalProperties: false, required: ["seconds", "name"],
    properties: {
      seconds: { type: "number", minimum: 0, description: "Tempo em segundos desde o início da sequência." },
      name: { type: "string", minLength: 1, maxLength: 120 },
      endSeconds: { type: "number", minimum: 0, description: "Posição final absoluta em segundos, opcional." }
    }
  }
};

function sendToPanel(endpoint, payload) {
  let session;
  try {
    session = JSON.parse(fs.readFileSync(sessionFile(), "utf8"));
  } catch {
    throw new Error("Abra o painel EditAI no Premiere e clique em Ativar conexão.");
  }
  if (!Number.isInteger(session?.port) || session.port < 1 || session.port > 65535 ||
      !/^[a-f0-9]{64}$/.test(session.token)) throw new Error("Sessão do EditAI inválida.");
  const body = JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1", port: session.port, path: endpoint, method: "POST",
      headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body), ...(codex ? { "X-EditAI-Client": "codex" } : {}) }
    }, res => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", chunk => {
        text += chunk;
        if (text.length > 8192) req.destroy();
      });
      res.on("error", reject);
      res.on("end", () => {
        try {
          const result = JSON.parse(text);
          if (res.statusCode !== 200) throw new Error(result.message);
          resolve(result.message);
        } catch (error) {
          reject(error);
        }
      });
    });
    req.setTimeout(endpoint === "/silence" ? 20000 : 5000, () => req.destroy(new Error("O painel EditAI não respondeu.")));
    req.on("error", () => reject(new Error("Conexão indisponível. Ative a conexão no painel EditAI.")));
    req.end(body);
  });
}

async function sendProposal(args) {
  if (!Number.isFinite(args?.seconds) || args.seconds < 0 ||
      typeof args.name !== "string" || !args.name.trim() || args.name.length > 120 ||
      (args.endSeconds !== undefined && (!Number.isFinite(args.endSeconds) || args.endSeconds <= args.seconds))) {
    throw new Error("Informe um tempo em segundos e um nome de até 120 caracteres.");
  }
  return sendToPanel("/marker", { seconds: args.seconds, name: args.name, endSeconds: args.endSeconds });
}

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const write = message => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
const versions = ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];

input.on("line", async line => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    write({ id: null, error: { code: -32700, message: "JSON inválido" } });
    return;
  }
  if (!message || !Object.prototype.hasOwnProperty.call(message, "id")) return;
  const { id, method, params } = message;
  let result;
  switch (method) {
    case "initialize":
      mcpLog("initialized");
      result = {
        protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[3],
        capabilities: { tools: {} },
        serverInfo: { name: "editai-premiere", version: "0.2.5" }
      };
      break;
    case "ping":
      result = {};
      break;
    case "tools/list":
      mcpLog("tools_listed");
      result = { tools: [markerTool, markerBatchTool, silenceTool, silenceStatusTool, projectTool, projectEditTool] };
      try {
        void sendToPanel("/ready", {}).catch(() => mcpLog("panel_unavailable", "BRIDGE_NOT_READY"));
      } catch {
        mcpLog("panel_unavailable", "BRIDGE_NOT_READY");
      }
      break;
    case "tools/call":
      if (![markerTool.name, markerBatchTool.name, silenceTool.name, silenceStatusTool.name, projectTool.name, projectEditTool.name].includes(params?.name)) {
        write({ id, error: { code: -32602, message: "Ferramenta desconhecida" } });
        return;
      }
      if (params.name === projectTool.name || params.name === projectEditTool.name) {
        try {
          const text = await sendToPanel(params.name === projectEditTool.name ? "/project-edit" : "/project", params.arguments || {});
          result = { content: [{ type: "text", text }] };
        } catch (error) {
          result = { isError: true, content: [{ type: "text", text: error.message }] };
        }
        break;
      }
      if (params.name === silenceTool.name || params.name === silenceStatusTool.name) {
        mcpLog("silence_requested");
        try {
          const text = await sendToPanel(params.name === silenceStatusTool.name ? "/silence-status" : "/silence", params.arguments || {});
          result = { content: [{ type: "text", text }] };
        } catch (error) {
          mcpLog("silence_request_failed", "REQUEST_FAILED");
          result = { isError: true, content: [{ type: "text", text: error.message }] };
        }
        break;
      }
      try {
        mcpLog("marker_requested");
        const text = params.name === markerBatchTool.name
          ? await sendToPanel("/marker", params.arguments || {})
          : await sendProposal(params.arguments);
        result = { content: [{ type: "text", text }] };
        mcpLog("marker_forwarded");
      } catch (error) {
        mcpLog("marker_request_failed", error.code || "REQUEST_FAILED");
        result = { isError: true, content: [{ type: "text", text: error.message }] };
      }
      break;
    default:
      write({ id, error: { code: -32601, message: "Método desconhecido" } });
      return;
  }
  write({ id, result });
});
