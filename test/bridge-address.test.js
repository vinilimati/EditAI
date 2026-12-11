import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { randomBytes } from "node:crypto";

test("consulta e repetição da análise reaproveitam o mesmo trabalho mesmo após falha", async () => {
  let rejectRender;
  let starts = 0;
  const sandbox = {
    connection: {}, busy: false, crypto: { randomBytes },
    panelLog() {}, status() {}, field() { return { checked: false, addEventListener() {} }; },
    readSequence() {
      starts++;
      return new Promise((_, reject) => { rejectRender = reject; });
    }
  };
  runInNewContext(await readFile(new URL("../cep/silence-action.js", import.meta.url), "utf8"), sandbox);
  const args = { rhythm: "rapido" };
  const first = JSON.parse(sandbox.analyzePremiereSilence(args));
  assert.equal(first.status, "running");
  assert.equal(JSON.parse(sandbox.analyzePremiereSilence(args)).jobId, first.jobId);
  assert.equal(JSON.parse(sandbox.silenceJobStatus()).jobId, first.jobId);
  rejectRender(new Error("Render interrompido"));
  await new Promise(resolve => setImmediate(resolve));
  const failed = JSON.parse(sandbox.analyzePremiereSilence(args));
  assert.equal(failed.status, "failed");
  assert.equal(failed.error, "Render interrompido");
  assert.equal(starts, 1);
});

test("aceita um preset WAV local e rejeita presets de vídeo", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "editai-preset-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const fs = createRequire(import.meta.url)("node:fs");
  const sandbox = { fs, field: () => ({ addEventListener() {} }) };
  runInNewContext(await readFile(new URL("../cep/silence-action.js", import.meta.url), "utf8"), sandbox);
  const preset = path.join(directory, "test.epr");
  fs.writeFileSync(preset, "<Preset><DoVideo>false</DoVideo><DoAudio>true</DoAudio><ExporterFileType>1463899717</ExporterFileType></Preset>");
  assert.equal(sandbox.readAudioPreset(preset), preset);
  fs.writeFileSync(preset, "<Preset><DoVideo>true</DoVideo><DoAudio>true</DoAudio><ExporterFileType>1463899717</ExporterFileType></Preset>");
  assert.throws(() => sandbox.readAudioPreset(preset), /apenas áudio/);
});

test("o painel mostra a porta real enquanto a ponte está ativa", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "editai-port-"));
  const session = path.join(directory, "session.json");
  const elements = new Map();
  const listeners = new Map();
  const applied = [];
  const load = createRequire(import.meta.url);
  const panel = await readFile(new URL("../cep/mcp-panel.js", import.meta.url), "utf8");
  const sandbox = {
    require: name => name === "child_process" ? {
      execFile(command, args, options, callback) {
        assert.equal(command, "powershell.exe");
        assert.equal(options.env.EDITAI_LOG_DIRECTORY, path.join(directory, "logs"));
        assert.ok(args.includes("-NonInteractive"));
        callback(new Error("Explorador indisponível no teste"));
      }
    } : load(name),
    path,
    sessionFile: () => session,
    logDirectory: () => path.join(directory, "logs"),
    writeDiagnostic() {},
    readSequence: async () => ({ sequence: "test-sequence", duration: 10 }),
    silenceTool: { name: "analisar_silencios_premiere" },
    silenceStatusTool: { name: "consultar_analise_silencios_premiere" },
    projectTool: { name: "consultar_projeto_premiere" },
    projectEditTool: { name: "editar_projeto_premiere" },
    cepCall: async expression => {
      assert.equal(expression, "EditAI.projectEditContext()");
      return "ok|project-1";
    },
    markerBatchTool: { name: "propor_marcadores_premiere" },
    describeProject: async () => '{"sequenceCount":2}',
    silenceJobStatus: id => `Consulta: ${id}`,
    analyzePremiereSilence: async ({ rhythm }) => `Ritmo: ${rhythm}`,
    applyMarkers: async action => { applied.push(action); },
    window: { addEventListener() {} },
    document: {
      getElementById(id) {
      if (!elements.has(id)) elements.set(id, {
        addEventListener(event, listener) { listeners.set(`${id}:${event}`, listener); },
        classList: { toggle() {} }
      });
        return elements.get(id);
      }
    }
  };
  runInNewContext(panel, sandbox);
  t.after(async () => {
    sandbox.stopBridge();
    await rm(directory, { recursive: true, force: true });
  });
  await sandbox.startBridge();
  const { port, token } = JSON.parse(await readFile(session, "utf8"));
  assert.ok(port > 0);
  assert.equal(elements.get("bridge-address").textContent, `Ponte local do EditAI · 127.0.0.1:${port}`);
  const endpoint = `http://127.0.0.1:${port}/mcp`;
  const rpc = (method, params, authorization = `Bearer ${token}`) => fetch(endpoint, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json", Connection: "close" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  });
  assert.equal((await rpc("tools/list", {}, "Bearer invalid")).status, 403);
  assert.notEqual(elements.get("codex")?.textContent, "MCP HTTP conectado");
  assert.equal((await (await rpc("initialize", { protocolVersion: "2025-03-26" })).json()).result.protocolVersion, "2025-03-26");
  const [{ name }] = (await (await rpc("tools/list")).json()).result.tools;
  assert.equal(elements.get("codex").textContent, "MCP HTTP conectado");
  const cherry = JSON.parse(sandbox.cherryConfiguration({ port, token })).mcpServers.EditAI;
  assert.equal(cherry.type, "streamableHttp");
  assert.equal(cherry.url, endpoint);
  const cherryResponse = await fetch(cherry.url, {
    method: "POST",
    headers: { ...cherry.headers, "Content-Type": "application/json", Connection: "close" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })
  });
  assert.equal(cherryResponse.status, 200);
  assert.ok((await cherryResponse.json()).result.tools.some(tool => tool.name === name));
  assert.equal(elements.get("cherry").textContent, "Cherry Studio conectado");
  const claudeReady = await fetch(`http://127.0.0.1:${port}/ready`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, Connection: "close" }, body: "{}"
  });
  assert.equal(claudeReady.status, 200);
  assert.equal(elements.get("connect").textContent, "Claude conectado");
  const proposal = await (await rpc("tools/call", { name, arguments: { name: "Revisão", seconds: 5 } })).json();
  assert.match(proposal.result.content[0].text, /Aprove no painel/);
  assert.equal(elements.get("marker").textContent, "5 s · Revisão");
  sandbox.showProposal(undefined);
  elements.get("direct-edit").checked = true;
  elements.get("backup").checked = true;
  const result = await (await rpc("tools/call", { name, arguments: { name: "Direto", seconds: 4 } })).json();
  assert.equal(result.result.content[0].text, "Backup criado e marcador aplicado.");
  assert.equal(applied[0].actions[0].args.name, "Direto");
  assert.equal(applied[0].backup, true);
  assert.equal(elements.get("proposal").hidden, true);
  elements.get("read-only").checked = true;
  const blocked = await (await rpc("tools/call", { name, arguments: { name: "Bloqueado", seconds: 6 } })).json();
  assert.equal(blocked.result.isError, true);
  assert.equal(applied.length, 1);
  elements.get("read-only").checked = false;
  const batch = await (await rpc("tools/call", {
    name: "propor_marcadores_premiere", arguments: { markers: [
      { name: "Pausa 1", seconds: 1, endSeconds: 3 }, { name: "Pausa 2", seconds: 5, endSeconds: 6 }
    ] }
  })).json();
  assert.match(batch.result.content[0].text, /2 marcadores aplicados/);
  assert.equal(applied.length, 2);
  assert.equal(applied[1].actions.length, 2);
  const invalidBatch = await (await rpc("tools/call", {
    name: "propor_marcadores_premiere", arguments: { markers: [
      { name: "Válido", seconds: 1 }, { name: "Inválido", seconds: 5, endSeconds: 11 }
    ] }
  })).json();
  assert.equal(invalidBatch.result.isError, true);
  assert.equal(applied.length, 2);
  const silence = await (await rpc("tools/call", {
    name: "analisar_silencios_premiere", arguments: { rhythm: "ritmado" }
  })).json();
  assert.equal(silence.result.content[0].text, "Ritmo: ritmado");
  const queried = await (await rpc("tools/call", {
    name: "consultar_analise_silencios_premiere", arguments: { jobId: "sample-job" }
  })).json();
  assert.equal(queried.result.content[0].text, "Consulta: sample-job");
  const project = await (await rpc("tools/call", { name: "consultar_projeto_premiere", arguments: {} })).json();
  assert.equal(JSON.parse(project.result.content[0].text).sequenceCount, 2);
  elements.get("direct-edit").checked = false;
  const proposalResult = await (await rpc("tools/call", {
    name: "editar_projeto_premiere", arguments: { operation: "createBin", binName: "Brutos" }
  })).json();
  assert.match(proposalResult.result.content[0].text, /Aprove no painel/);
  assert.match(elements.get("marker").textContent, /Criar pasta.*Brutos/);
  sandbox.showProposal(undefined);
  sandbox.stopBridge();
  assert.equal(elements.get("codex").textContent, "Conectar ao Codex");
  assert.equal(elements.get("connect").textContent, "Conectar ao Claude");
  assert.equal(elements.get("cherry").textContent, "Copiar configuração MCP");
  assert.equal(elements.get("bridge-address").textContent, "Ponte local inativa.");
  await assert.rejects(readFile(session), { code: "ENOENT" });
  await listeners.get("logs:click")();
  assert.equal(elements.get("logs-location").hidden, false);
  assert.equal(elements.get("logs-path").value, path.join(directory, "logs"));
  assert.match(elements.get("logs-result").textContent, /Copie o caminho/);
});
