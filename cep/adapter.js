function cepCall(expression) {
  return new Promise((resolve, reject) => {
    window.__adobe_cep__.evalScript(expression, result => {
      if (result === "ok" || result.startsWith("ok|")) resolve(result);
      else {
        const message = typeof result === "string" && result.startsWith("error|") ? result.slice(6) : null;
        const error = new Error(message || "Falha na comunicação com o Premiere.");
        error.code = !message ? "CEP_NO_RESPONSE"
          : message.includes("backup") ? "PROJECT_BACKUP_FAILED"
          : message.includes("sequência ativa mudou") ? "SEQUENCE_CHANGED"
          : message.includes("fora da duração") ? "MARKER_OUT_OF_BOUNDS"
          : message.includes("Marcadores criados:") ? "MARKER_CREATION_FAILED"
          : "PREMIERE_REJECTED";
        reject(error);
      }
    });
  });
}

async function readSequence() {
  const [, id, seconds, reported] = (await cepCall("EditAI.context()")).split("|");
  const duration = Number(seconds);
  if (!(duration > 0)) throw new Error("A sequência precisa ter conteúdo.");
  return { sequence: id, duration, reportedDuration: Number(reported) };
}

async function describeProject(args = {}) {
  const view = args?.view ?? "overview";
  if (view !== "overview") {
    const parsers = {
      sequences: ([name, id, active]) => ({ name: decodeURIComponent(name), id, active: active === "1" }),
      offlineMedia: ([name]) => ({ name: decodeURIComponent(name) }),
      markers: ([name, start, end, comments]) => ({
        name: decodeURIComponent(name), startSeconds: parseTime(start),
        endSeconds: parseTime(end), comments: decodeURIComponent(comments)
      }),
      gaps: ([start, end]) => ({ startSeconds: Number(start), endSeconds: Number(end) })
    };
    if (!Object.prototype.hasOwnProperty.call(parsers, view)) throw new Error("Consulta de projeto desconhecida.");
    const [header, ...lines] = (await cepCall(`EditAI.projectInspection(${JSON.stringify(view)})`)).split("\n");
    const total = Number(header.slice(3));
    const items = lines.filter(Boolean).map(row => parsers[view](row.split("|")));
    return JSON.stringify({ view, total, truncated: total > items.length, items });
  }
  const [, count, hasActive, name, content, reported, video, audio] =
    (await cepCall("EditAI.projectOverview()")).split("|");
  return JSON.stringify({
    sequenceCount: Number(count),
    activeSequence: hasActive === "1" ? {
      name: decodeURIComponent(name), contentEndSeconds: Number(content),
      premiereReportedEndSeconds: Number(reported), videoTracks: Number(video), audioTracks: Number(audio)
    } : null
  });
}

function parseTime(value) {
  return value === "" ? null : Number(value);
}

function backupDirectory() {
  return path.join(path.dirname(sessionFile()), "backups");
}

async function backupForEdit(sequence, projectId) {
  let projectPath;
    const result = await cepCall(`EditAI.saveForBackup(${JSON.stringify(sequence ?? null)}, ${JSON.stringify(projectId ?? null)})`);
    projectPath = decodeURIComponent(result.slice(3));
    try {
      const source = fs.statSync(projectPath);
      if (!source.isFile() || source.size < 1) throw new Error("Arquivo de projeto indisponível.");
      const directory = backupDirectory();
      fs.mkdirSync(directory, { recursive: true });
      const stem = path.basename(projectPath).replace(/\.prproj$/i, "").slice(0, 64);
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const target = path.join(directory, `${stem} - ${timestamp}-${crypto.randomBytes(4).toString("hex")}.prproj`);
      fs.copyFileSync(projectPath, target, fs.constants.COPYFILE_EXCL);
      if (fs.statSync(target).size !== source.size) throw new Error("Cópia incompleta.");
      panelLog("marker_backup_created");
    } catch (cause) {
      panelLog("project_backup_copy_failed", cause.code || "BACKUP_COPY_FAILED");
      const error = new Error("Não foi possível copiar o projeto para a pasta de backups. A edição foi interrompida.");
      error.code = "PROJECT_BACKUP_FAILED";
      throw error;
    }
  return projectPath;
}

async function applyMarkers(approved) {
  const projectPath = approved.backup ? await backupForEdit(approved.sequence) : null;
  const entries = approved.actions.map(({ args }) => [args.seconds, args.name, args.endSeconds ?? null]);
  const argumentsJson = JSON.stringify([approved.sequence, entries, projectPath || null]);
  const argumentsSource = argumentsJson.slice(1, -1).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  await cepCall(`EditAI.applyMarkers(${argumentsSource})`);
}

function providerFetch(url, options) {
  const transport = require(url.startsWith("https:") ? "https" : "http");
  return new Promise((resolve, reject) => {
    const request = transport.request(url, options, response => {
      response.setEncoding("utf8");
      let body = "";
      response.on("data", chunk => {
        body += chunk;
        if (body.length > 1_000_000) request.destroy(new Error("Resposta do provedor muito grande."));
      });
      response.on("error", reject);
      response.on("end", () => resolve({
        ok: response.statusCode >= 200 && response.statusCode < 300,
        status: response.statusCode,
        json: () => JSON.parse(body)
      }));
    });
    request.on("error", reject);
    const abort = () => request.destroy(new Error("Tempo de resposta do provedor esgotado."));
    options.signal.addEventListener("abort", abort);
    request.on("close", () => options.signal.removeEventListener("abort", abort));
    request.end(options.body);
  });
}
