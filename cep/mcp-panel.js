const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
const { spawn, execFile } = require("child_process");
const field = id => document.getElementById(id);
const status = text => { field("status").textContent = text; };
const clientStatus = text => { field("client-status").textContent = text; };
const activityLabels = {
  proposal_received: "Pedido de marcador recebido.",
  proposal_ready: "Sequência verificada. Aguardando aprovação.",
  proposal_approved: "Você aprovou a edição.",
  proposal_declined: "Você recusou a edição.",
  proposal_failed: "Não foi possível preparar a edição.",
  marker_backup_requested: "Preparando backup antes da edição.",
  marker_backup_created: "Cópia do projeto criada.",
  direct_edit_requested: "Executando pedido do chat.",
  marker_applied_with_backup: "Backup criado. Marcador aplicado na sequência.",
  marker_applied: "Marcador aplicado na sequência.",
  project_edit_applied: "Edição do projeto concluída.",
  project_edit_failed: "O Premiere não concluiu a edição do projeto.",
  marker_failed: "O Premiere não concluiu a edição.",
  silence_analysis_started: "Buscando o áudio da sequência ativa.",
  silence_audio_render_started: "O Premiere está renderizando o áudio da sequência.",
  silence_audio_decoding: "Decodificando áudio localmente.",
  silence_analysis_completed: "Análise concluída. Intervalos enviados ao chat.",
  silence_analysis_failed: "Não foi possível analisar o áudio."
};
const panelLog = (event, code) => {
  writeDiagnostic("premiere", event, code);
  if (!activityLabels[event]) return;
  const list = field("activity");
  if (typeof list.prepend !== "function") return;
  const item = document.createElement("li");
  item.textContent = activityLabels[event];
  list.prepend(item);
  field("activity-empty").hidden = true;
  while (list.children.length > 25) list.lastElementChild.remove();
};

function setConnectionBadge(state, label) {
  const badge = field("connection-badge");
  badge.setAttribute?.("data-state", state);
  badge.textContent = label;
}

for (const id of ["read-only", "backup", "direct-edit"]) {
  try {
    field(id).checked = window.localStorage.getItem(`editai:${id}`) === "true";
  } catch { /* Continue with session defaults. */ }
  field(id).addEventListener("change", () => {
    try {
      window.localStorage.setItem(`editai:${id}`, String(field(id).checked));
    } catch { /* Keep the session value. */ }
  });
}
const connectionLabels = {
  connect: ["Conectar ao Claude", "Claude conectado"],
  codex: ["Conectar ao Codex", "MCP HTTP conectado"],
  cherry: ["Copiar configuração MCP", "Cherry Studio conectado"]
};

function setClientDetected(button, detected) {
  const element = field(button);
  element.textContent = connectionLabels[button][detected ? 1 : 0];
  element.classList.toggle("connected", detected);
  element.title = detected ? "Ferramenta consultada nesta sessão." : "";
  if (detected) setConnectionBadge("connected", "Cliente detectado");
}
let connection;
let proposal;
let busy = false;
const bridgePort = 37845;
const markerTool = {
  name: "propor_marcador_premiere",
  description: "Cria um marcador simples ou de intervalo na sequência ativa. Para cobrir uma pausa, envie seconds e endSeconds no mesmo marcador. A execução segue a configuração de aprovação do painel.",
  inputSchema: {
    type: "object", additionalProperties: false, required: ["name", "seconds"],
    properties: {
      name: { type: "string", minLength: 1, maxLength: 120, description: "Nome exato do marcador, sem a posição solicitada." },
      seconds: { type: "number", minimum: 0, description: "Posição inicial em segundos desde o início da sequência." },
      endSeconds: { type: "number", minimum: 0, description: "Posição final absoluta em segundos, para um marcador de intervalo." }
    }
  }
};

function showProposal(value) {
  proposal = value;
  field("proposal").hidden = !value;
  field("approve").textContent = value?.edit ? "Aplicar edição" : "Aplicar marcadores";
  field("marker").textContent = !value ? "" : value.edit ? value.edit.label : value.actions.length === 1
    ? formatMarker(value.actions[0].args)
    : `${value.actions.length} marcadores de silêncio na sequência.`;
}

function formatMarker({ seconds, name, endSeconds }) {
  return endSeconds === undefined ? `${seconds} s · ${name}` : `${seconds}–${endSeconds} s · ${name}`;
}

async function publishMarkerPlan(plan, active) {
  return publishEditPlan(plan, active, "marcadores");
}

async function publishEditPlan(plan, active, label) {
  if (!active()) throw new Error("Conexão interrompida.");
  if (field("read-only").checked) throw new Error("O EditAI está em modo somente leitura.");
  if (field("direct-edit").checked) {
    panelLog("direct_edit_requested");
    return plan.edit ? performProjectEdit(plan.edit) : performMarker(plan);
  }
  showProposal(plan);
  status(`Pedido recebido do chat. Revise a proposta de ${label}.`);
  panelLog("proposal_ready");
  return `Proposta recebida. Aprove no painel EditAI para aplicar ${label}.`;
}

async function queueProjectEdit(args, active) {
  if (field("read-only").checked) throw new Error("O EditAI está em modo somente leitura.");
  if (busy || proposal) throw new Error("Conclua a operação atual primeiro.");
  busy = true;
  try {
    const projectId = decodeURIComponent((await cepCall("EditAI.projectEditContext()")).slice(3));
    const operation = args?.operation;
    const payload = {};
    let label;
    if (operation === "createBin" || operation === "importMedia") {
      if (args.binName !== undefined) {
        if (typeof args.binName !== "string" || !args.binName.trim() || args.binName.length > 120) {
          throw new Error("Informe um nome de pasta válido.");
        }
        payload.binName = args.binName.trim();
      }
      if (operation === "createBin") {
        if (!payload.binName) throw new Error("Informe o nome da pasta do projeto.");
        label = `Criar pasta “${payload.binName}”`;
      } else {
        if (!Array.isArray(args.files) || !args.files.length || args.files.length > 16 ||
          args.files.some(file => typeof file !== "string" || !/^[a-z]:[\\/]/i.test(file) || file.includes("\0"))) {
          throw new Error("Informe de 1 a 16 caminhos absolutos de arquivos de mídia no Windows.");
        }
        payload.files = [...new Set(args.files)];
        label = `Importar: ${payload.files.map(file => path.win32.basename(file)).join(", ")}`;
      }
    } else if (operation === "createSequenceFromBin") {
      if ([args.binName, args.sequenceName].some(name =>
        typeof name !== "string" || !name.trim() || name.length > 120)) {
        throw new Error("Informe o nome da pasta e da nova sequência.");
      }
      payload.binName = args.binName.trim();
      payload.sequenceName = args.sequenceName.trim();
      label = `Montar “${payload.sequenceName}” com os clipes de “${payload.binName}”`;
    } else if (operation === "setTrackMute") {
      if (!Number.isSafeInteger(args.track) || args.track < 1 || typeof args.muted !== "boolean") {
        throw new Error("Informe a faixa de áudio e o estado de mudo.");
      }
      payload.sequenceId = (await readSequence()).sequence;
      payload.track = args.track;
      payload.muted = args.muted;
      label = `${args.muted ? "Silenciar" : "Reativar"} A${args.track}`;
    } else if (operation === "renameVideoClips") {
      if (!Number.isSafeInteger(args.track) || args.track < 1 ||
          typeof args.prefix !== "string" || !args.prefix.trim() || args.prefix.length > 100) {
        throw new Error("Informe a faixa de vídeo e um prefixo válido.");
      }
      payload.sequenceId = (await readSequence()).sequence;
      payload.track = args.track;
      payload.prefix = args.prefix.trim();
      label = `Renomear os clipes de V${args.track} como ${payload.prefix} 01, 02…`;
    } else {
      throw new Error("Operação de projeto desconhecida.");
    }
    return await publishEditPlan({ edit: { projectId, operation, payload, label } }, active, "edição do projeto");
  } finally {
    busy = false;
  }
}

async function performProjectEdit(edit) {
  if (field("read-only").checked) throw new Error("O EditAI está em modo somente leitura.");
  try {
    if (field("backup").checked) await backupForEdit(edit.payload.sequenceId, edit.projectId);
    const params = [edit.projectId, edit.operation, edit.payload].map(value =>
      JSON.stringify(value).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")).join(",");
    const message = (await cepCall(`EditAI.applyProjectEdit(${params})`)).slice(3);
    status(message);
    panelLog("project_edit_applied");
    return message;
  } catch (error) {
    status(error.message);
    panelLog("project_edit_failed", error.code || "APPLY_FAILED");
    throw error;
  }
}

function reply(response, code, message) {
  response.writeHead(code, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ message }));
}

async function queueMarker(args, active) {
  if (field("read-only").checked) throw new Error("O EditAI está em modo somente leitura.");
  if (busy || proposal) throw new Error("Aprove ou recuse o pedido atual no painel EditAI primeiro.");
  busy = true;
  panelLog("proposal_received");
  try {
    const { sequence, duration } = await readSequence();
    if (!active()) throw new Error("Conexão interrompida.");
    const markers = args?.markers ?? [args];
    if (!Array.isArray(markers) || !markers.length || markers.length > 100) {
      throw new Error("Informe de 1 a 100 marcadores.");
    }
    const actions = markers.map(marker => {
      if (!Number.isFinite(marker?.seconds) || marker.seconds < 0 || marker.seconds >= duration ||
          typeof marker.name !== "string" || !marker.name.trim() || marker.name.length > 120 ||
          (marker.endSeconds !== undefined && (!Number.isFinite(marker.endSeconds) ||
            marker.endSeconds <= marker.seconds || marker.endSeconds > duration))) {
        throw new Error("O lote contém um marcador inválido ou fora da sequência.");
      }
      return { args: { seconds: marker.seconds, name: marker.name.trim(), endSeconds: marker.endSeconds } };
    });
    return await publishMarkerPlan({ sequence, actions }, active);
  } catch (error) {
    panelLog("proposal_failed", error.code || "INVALID_PROPOSAL");
    throw error;
  } finally {
    busy = false;
  }
}

async function handleMcp(data, response, active, clientButton) {
  const send = message => {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ jsonrpc: "2.0", ...message }));
  };
  let rpc;
  try {
    rpc = JSON.parse(data);
  } catch {
    return send({ id: null, error: { code: -32700, message: "JSON inválido." } });
  }
  if (!rpc || rpc.jsonrpc !== "2.0" || typeof rpc.method !== "string") {
    return send({ id: null, error: { code: -32600, message: "Pedido MCP inválido." } });
  }
  if (!Object.prototype.hasOwnProperty.call(rpc, "id")) {
    response.writeHead(202);
    response.end();
    return;
  }
  const { id, method, params } = rpc;
  if (method === "initialize") {
    const versions = ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];
    return send({ id, result: {
      protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : "2025-03-26",
      capabilities: { tools: {} }, serverInfo: { name: "editai-premiere", version: "0.2.8" }
    } });
  }
  if (method === "ping") return send({ id, result: {} });
  if (method === "tools/list") {
    setClientDetected(clientButton, true);
    clientStatus(clientButton === "cherry" ? "Cherry Studio detectado nesta sessão." : "Cliente MCP HTTP detectado nesta sessão.");
    panelLog("mcp_http_detected");
    return send({ id, result: { tools: [markerTool, markerBatchTool, silenceTool, silenceStatusTool, projectTool, projectEditTool] } });
  }
  if (method !== "tools/call") return send({ id, error: { code: -32601, message: "Método desconhecido." } });
  if (![markerTool.name, markerBatchTool.name, silenceTool.name, silenceStatusTool.name, projectTool.name, projectEditTool.name].includes(params?.name)) return send({ id, error: { code: -32602, message: "Ferramenta desconhecida." } });
  setClientDetected(clientButton, true);
  try {
    const text = params.name === projectEditTool.name ? await queueProjectEdit(params.arguments, active)
      : params.name === projectTool.name ? await describeProject(params.arguments)
      : params.name === silenceStatusTool.name ? silenceJobStatus(params.arguments?.jobId)
      : params.name === silenceTool.name
      ? await analyzePremiereSilence(params.arguments, active)
      : await queueMarker(params.arguments, active);
    send({ id, result: { content: [{ type: "text", text }] } });
  } catch (error) {
    send({ id, result: { isError: true, content: [{ type: "text", text: error.message }] } });
  }
}

function handleRequest(request, response, token, server) {
  if (!["/marker", "/ready", "/mcp", "/silence", "/silence-status", "/project", "/project-edit"].includes(request.url) ||
      request.headers.authorization !== `Bearer ${token}` || request.headers.origin) {
    reply(response, 403, "Conexão local não autorizada.");
    return;
  }
  if (request.method !== "POST") {
    response.writeHead(405, { Allow: "POST" });
    response.end();
    return;
  }
  let data = "";
  request.setEncoding("utf8");
  request.on("error", () => {});
  request.on("data", chunk => {
    data += chunk;
    if (data.length > 4096) request.destroy();
  });
  request.on("end", async () => {
    const active = () => connection?.server === server && !response.destroyed;
    if (!active()) {
      reply(response, 503, "Conexão pausada.");
      return;
    }
    if (request.url === "/mcp") {
      await handleMcp(data, response, active, request.headers["x-editai-client"] === "cherry" ? "cherry" : "codex");
      return;
    }
    clientStatus(request.headers["x-editai-client"] === "codex"
      ? "Codex detectado nesta sessão."
      : "Cliente MCP detectado nesta sessão.");
    if (request.url === "/ready") {
      setClientDetected(request.headers["x-editai-client"] === "codex" ? "codex" : "connect", true);
      panelLog("mcp_detected");
      reply(response, 200, "Ferramenta EditAI localizada.");
      return;
    }
    try {
      const args = JSON.parse(data);
      const message = request.url === "/project-edit" ? await queueProjectEdit(args, active)
        : request.url === "/project" ? await describeProject(args)
        : request.url === "/silence-status" ? silenceJobStatus(args?.jobId)
        : request.url === "/silence"
        ? await analyzePremiereSilence(args, active)
        : await queueMarker(args, active);
      setClientDetected(request.headers["x-editai-client"] === "codex" ? "codex" : "connect", true);
      reply(response, 200, message);
    } catch (error) {
      reply(response, 400, error.message);
    }
  });
}

async function startBridge() {
  if (connection) return;
  const file = sessionFile();
  const keyFile = path.join(path.dirname(file), "mcp-local.key");
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  try {
    fs.writeFileSync(keyFile, crypto.randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  const token = fs.readFileSync(keyFile, "utf8");
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("A credencial local do EditAI está inválida.");
  const server = http.createServer((req, res) => handleRequest(req, res, token, server));
  server.setTimeout(25000, socket => socket.destroy());
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(bridgePort, "127.0.0.1", resolve);
    });
    const port = server.address().port;
    const staging = `${file}.${token.slice(0, 16)}.tmp`;
    try {
      fs.writeFileSync(staging, JSON.stringify({ token, port }), { mode: 0o600, flag: "wx" });
      fs.renameSync(staging, file);
    } finally {
      if (fs.existsSync(staging)) fs.unlinkSync(staging);
    }
    connection = { server, token, port };
    setConnectionBadge("waiting", "Aguardando cliente");
    field("bridge-address").textContent = `Ponte local do EditAI · 127.0.0.1:${port}`;
    panelLog("bridge_started");
    field("toggle").textContent = "Pausar conexão";
    status("Conexão ativa. Deixe o painel aberto enquanto usa o chat.");
    clientStatus("Aguardando o cliente MCP carregar a ferramenta EditAI.");
  } catch (error) {
    server.close();
    if (error.code === "EADDRINUSE") throw new Error(`Porta local ${bridgePort} ocupada. Feche outra instância do EditAI e tente novamente.`);
    throw error;
  }
}

function stopBridge() {
  if (!connection) return;
  const { server, token } = connection;
  connection = undefined;
  panelLog("bridge_stopped");
  server.close();
  try {
    const file = sessionFile();
    if (JSON.parse(fs.readFileSync(file, "utf8")).token === token) fs.unlinkSync(file);
  } catch {
    // A stale session cannot connect after the server closes.
  }
  showProposal(undefined);
  field("toggle").textContent = "Ativar conexão";
  status("Conexão desligada.");
  clientStatus("");
  setConnectionBadge("paused", "Pausada");
  setClientDetected("connect", false);
  setClientDetected("codex", false);
  setClientDetected("cherry", false);
  field("bridge-address").textContent = "Ponte local inativa.";
}

function launchWindowsApp(executable, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

async function openClaude(bundle) {
  const local = process.env.LOCALAPPDATA;
  const candidates = local ? [
    path.join(local, "AnthropicClaude", "Claude.exe"),
    path.join(local, "Programs", "Claude", "Claude.exe")
  ] : [];
  const executable = candidates.find(candidate => fs.existsSync(candidate));
  if (executable) {
    await launchWindowsApp(executable, [bundle]);
    return;
  }
  const appId = await new Promise((resolve, reject) => {
    execFile("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-Command",
      "Get-StartApps | Where-Object { $_.Name -eq 'Claude' -and $_.AppID -match '^[A-Za-z0-9._!-]+$' } | Select-Object -First 1 -ExpandProperty AppID"
    ], { windowsHide: true, timeout: 8000 }, (error, stdout) => {
      if (error) reject(new Error("Não foi possível localizar o Claude Desktop no Windows."));
      else resolve(stdout.trim());
    });
  });
  if (!appId) throw new Error("Claude Desktop não encontrado no menu Iniciar.");
  await launchWindowsApp("explorer.exe", [`shell:AppsFolder\\${appId}`]);
}

async function toggleConnection(install) {
  if (busy) return;
  busy = true;
  try {
    if (install) {
      await startBridge();
      const rawPath = window.__adobe_cep__.getSystemPath("extension");
      const folder = decodeURI(rawPath.replace(/^file:\/\/\//i, ""));
      const bundle = path.join(folder, "connect", "EditAI-Claude.mcpb");
      if (!fs.existsSync(bundle)) throw new Error("Pacote Claude ausente. Reinstale o EditAI.");
      const clipboard = window.cep?.clipboard;
      if (clipboard?.setContent) clipboard.setContent(bundle);
      field("bundle-path").textContent = bundle;
      field("setup-steps").hidden = false;
      await openClaude(bundle);
      status("Claude aberto. Se aparecer a confirmação da extensão, clique em Instalar.");
    } else if (connection) {
      stopBridge();
    } else {
      await startBridge();
    }
  } catch (error) {
    panelLog("connection_failed", error.code || "CONNECT_FAILED");
    status(error.message);
  } finally {
    busy = false;
  }
}

field("connect").addEventListener("click", () => toggleConnection(true));
field("codex").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  try {
    const directory = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
    const runtime = path.join(process.env["ProgramFiles(x86)"] || process.env.ProgramFiles || "C:\\Program Files (x86)", "EditAI", "mcp");
    await startBridge();
    const changed = registerCodex(fs, path, crypto, {
      directory, runtime, port: connection.port, token: connection.token
    });
    field("setup-steps").hidden = true;
    status(changed
      ? "MCP do Codex configurado. Abra o Codex ou reinicie-o se já estiver aberto."
      : "MCP do Codex já configurado. Deixe o painel ativo e faça o pedido no Codex.");
    panelLog("codex_configured");
  } catch (error) {
    panelLog("codex_setup_failed", error.code || "CODEX_SETUP_FAILED");
    status(error.message);
  } finally {
    busy = false;
  }
});
function cherryConfiguration({ port, token }) {
  return JSON.stringify({
    mcpServers: {
      EditAI: {
        name: "EditAI", type: "streamableHttp", url: `http://127.0.0.1:${port}/mcp`,
        headers: { Authorization: `Bearer ${token}`, "X-EditAI-Client": "cherry" }
      }
    }
  }, null, 2);
}

field("cherry").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  try {
    await startBridge();
    await new Promise((resolve, reject) => {
      const child = execFile("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-Command",
        "$config = [Console]::In.ReadToEnd(); Set-Clipboard -Value $config -ErrorAction Stop"
      ], { windowsHide: true, timeout: 8000 }, error => error ? reject(error) : resolve());
      child.stdin.on("error", reject);
      child.stdin.end(cherryConfiguration(connection));
    });
    field("cherry-steps").hidden = false;
    status("Configuração MCP copiada. Importe o JSON no Cherry Studio.");
    panelLog("cherry_configuration_copied");
  } catch (error) {
    status("Não foi possível preparar a configuração do Cherry Studio.");
    panelLog("cherry_setup_failed", error.code || "CHERRY_SETUP_FAILED");
  } finally {
    busy = false;
  }
});
field("toggle").addEventListener("click", () => toggleConnection(false));
field("logs").addEventListener("click", async () => {
  const directory = logDirectory();
  const diagnosticPath = field("logs-path");
  diagnosticPath.value = directory;
  field("logs-location").hidden = false;
  field("logs-result").textContent = "Abrindo a pasta no Explorador…";
  try {
    fs.mkdirSync(directory, { recursive: true });
    await new Promise((resolve, reject) => {
      execFile("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-Command", "Invoke-Item -LiteralPath $env:EDITAI_LOG_DIRECTORY -ErrorAction Stop"
      ], {
        env: { ...process.env, EDITAI_LOG_DIRECTORY: directory }, windowsHide: true, timeout: 8000
      }, error => error ? reject(error) : resolve());
    });
    field("logs-result").textContent = "Se a janela não aparecer, copie o caminho para o Explorador.";
    panelLog("logs_folder_open_requested");
  } catch {
    field("logs-result").textContent = "Não consegui abrir o Explorador. Copie o caminho abaixo.";
    panelLog("logs_folder_open_failed", "EXPLORER_OPEN_FAILED");
  }
});
field("logs-path").addEventListener("click", () => field("logs-path").select());
field("backups").addEventListener("click", async () => {
  const directory = backupDirectory();
  try {
    fs.mkdirSync(directory, { recursive: true });
    await new Promise((resolve, reject) => {
      execFile("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-Command", "Invoke-Item -LiteralPath $env:EDITAI_BACKUP_DIR -ErrorAction Stop"
      ], { env: { ...process.env, EDITAI_BACKUP_DIR: directory }, windowsHide: true, timeout: 8000 },
      error => error ? reject(error) : resolve());
    });
    status("Pasta de backups solicitada ao Explorador.");
  } catch {
    status("Não consegui abrir a pasta. Backups em %LOCALAPPDATA%\\EditAI\\backups.");
  }
});

async function performMarker({ sequence, actions }) {
  const backup = field("backup").checked === true;
  if (backup) panelLog("marker_backup_requested");
  try {
    await applyMarkers({ sequence, actions, backup });
    const message = actions.length > 1 ? `${backup ? "Backup criado. " : ""}${actions.length} marcadores aplicados.`
      : backup ? "Backup criado e marcador aplicado." : "Marcador aplicado na sequência.";
    status(message);
    panelLog(backup ? "marker_applied_with_backup" : "marker_applied");
    return message;
  } catch (error) {
    panelLog("marker_failed", error.code || "APPLY_FAILED");
    status(error.message);
    throw error;
  }
}
field("reject").addEventListener("click", () => {
  panelLog("proposal_declined");
  showProposal(undefined);
  status("Pedido recusado. Aguardando novo pedido.");
});
field("approve").addEventListener("click", async () => {
  if (!proposal || busy) return;
  if (field("read-only").checked) {
    status("Desative Somente leitura para aplicar o marcador.");
    return;
  }
  const plan = proposal;
  showProposal(undefined);
  busy = true;
  panelLog("proposal_approved");
  try {
    if (plan.edit) await performProjectEdit(plan.edit);
    else await performMarker(plan);
  } catch {
    // performMarker has already reported the error.
  } finally {
    busy = false;
  }
});
window.addEventListener("unload", stopBridge);
panelLog("panel_opened");
