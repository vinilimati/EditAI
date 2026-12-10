import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import configModule from "../mcp/claude-config.cjs";
import codexConfig from "../mcp/codex-config.cjs";

test("registra o MCP no Codex sem sobrescrever configurações existentes", async t => {
  const directory = await mkdtemp(join(tmpdir(), "editai-codex-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const runtime = join(directory, "runtime");
  await mkdir(runtime);
  for (const name of ["node.exe", "server.cjs", "bridge.cjs", "diagnostics.cjs"]) {
    await writeFile(join(runtime, name), "");
  }
  const file = join(directory, "config.toml");
  const original = 'model = "my-model"\r\n\r\n[mcp_servers.other]\r\ncommand = "other"';
  await writeFile(file, original);
  const register = () => codexConfig.registerCodex(fs, path, crypto, {
    directory, runtime, port: 37845, token: "ab".repeat(32)
  });
  assert.equal(register(), true);
  assert.equal(register(), false);
  const result = fs.readFileSync(file, "utf8");
  assert.ok(result.startsWith(original + "\r\n\r\n[mcp_servers.editai_premiere]"));
  assert.match(result, /url = "http:\/\/127\.0\.0\.1:37845\/mcp"/);
  assert.doesNotMatch(result, /node\.exe/);
  assert.equal(fs.readFileSync(file + ".editai-backup", "utf8"), original);
  const conflict = '[mcp_servers."editai_premiere"]\ncommand = "custom"\n';
  await writeFile(file, conflict);
  assert.throws(register, /já existe/i);
  assert.equal(fs.readFileSync(file, "utf8"), conflict);
  const legacy = [
    original, "", "[mcp_servers.editai_premiere]",
    `command = ${JSON.stringify(join(runtime, "node.exe"))}`,
    `args = [${JSON.stringify(join(runtime, "server.cjs"))}, "--client=codex"]`,
    'env_vars = ["LOCALAPPDATA"]', ""
  ].join("\r\n");
  await writeFile(file, legacy);
  assert.equal(register(), true);
  assert.equal(fs.readFileSync(file, "utf8"), result);
});

test("registra o MCP local e preserva as outras configurações do Claude", async t => {
  const directory = await mkdtemp(join(tmpdir(), "editai-claude-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, "claude_desktop_config.json");
  const original = JSON.stringify({ theme: "dark", mcpServers: { other: { command: "other" } } });
  await writeFile(file, original);
  for (const name of ["node.exe", "server.cjs", "bridge.cjs"]) await writeFile(join(directory, name), "");
  assert.equal(configModule.configureClaude(file, directory, fs, path, crypto), true);
  assert.equal(configModule.configureClaude(file, directory, fs, path, crypto), false);
  const result = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(result.theme, "dark");
  assert.deepEqual(result.mcpServers.other, { command: "other" });
  assert.deepEqual(result.mcpServers["editai-premiere"], {
    command: join(directory, "node.exe"), args: [join(directory, "server.cjs")]
  });
  assert.equal(fs.readFileSync(file + ".editai-backup", "utf8"), original);
});

test("cliente MCP anuncia o marcador e encaminha uma proposta autenticada", { timeout: 10000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), "editai-mcp-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const token = "ab".repeat(32);
  const calls = [];
  const bridge = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    calls.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks)) });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ message: "Aguardando aprovação" }));
  });
  bridge.listen(0, "127.0.0.1");
  await once(bridge, "listening");
  t.after(() => bridge.close());
  await mkdir(join(directory, "EditAI"));
  await writeFile(join(directory, "EditAI", "mcp-session.json"), JSON.stringify({ port: bridge.address().port, token }));
  const child = spawn(process.execPath, [fileURLToPath(new URL("../mcp/server.cjs", import.meta.url))], {
    env: { ...process.env, LOCALAPPDATA: directory }
  });
  t.after(() => child.kill());
  const reader = createInterface({ input: child.stdout });
  const lines = reader[Symbol.asyncIterator]();

  let id = 0;
  async function request(method, params) {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) + "\n");
    const response = JSON.parse((await lines.next()).value);
    assert.equal(response.id, id);
    return response.result;
  }

  assert.equal((await request("initialize", { protocolVersion: "2025-06-18" })).protocolVersion, "2025-06-18");
  const [{ name }] = (await request("tools/list")).tools;
  assert.equal(name, "propor_marcador_premiere");
  assert.equal((await request("tools/call", { name, arguments: { seconds: -1, name: "Inválido" } })).isError, true);
  const marker = { seconds: 5, name: "Revisão" };
  const result = await request("tools/call", { name, arguments: marker });
  assert.equal(result.content[0].text, "Aguardando aprovação");
  assert.deepEqual(calls, [
    { url: "/ready", auth: `Bearer ${token}`, body: {} },
    { url: "/marker", auth: `Bearer ${token}`, body: marker }
  ]);
  const logs = fs.readFileSync(join(directory, "EditAI", "logs", "claude-mcp.jsonl"), "utf8");
  const entries = logs.trim().split("\n").map(line => JSON.parse(line));
  assert.ok(entries.some(entry => entry.event === "marker_request_failed" && entry.code === "REQUEST_FAILED"));
  assert.ok(entries.some(entry => entry.event === "marker_forwarded"));
  assert.ok(!logs.includes(token));
  assert.ok(!logs.includes(marker.name));
});
