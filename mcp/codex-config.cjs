function registerCodex(fs, path, crypto, { directory, runtime, port, token }) {
  const file = path.join(directory, "config.toml");
  const node = path.join(runtime, "node.exe");
  const server = path.join(runtime, "server.cjs");
  fs.mkdirSync(directory, { recursive: true });
  let original;
  try {
    original = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const lines = [
    "[mcp_servers.editai_premiere]",
    `url = "http://127.0.0.1:${port}/mcp"`,
    `http_headers = { Authorization = "Bearer ${token}" }`
  ];
  const existing = original || "";
  const eol = existing.includes("\r\n") ? "\r\n" : "\n";
  const oldEntry = [
    "[mcp_servers.editai_premiere]", `command = ${JSON.stringify(node)}`,
    `args = [${JSON.stringify(server)}, "--client=codex"]`, 'env_vars = ["LOCALAPPDATA"]'
  ].join(eol);
  if (existing.split(eol + eol).some(block => block.trim() === lines.join(eol))) return false;
  const managed = existing.split(eol + eol).find(block => {
    const text = block.trim();
    return text === oldEntry || /^\[mcp_servers\.editai_premiere\]\r?\nurl = "http:\/\/127\.0\.0\.1:\d+\/mcp"\r?\nhttp_headers = \{ Authorization = "Bearer [a-f0-9]{64}" \}$/.test(text);
  });
  if (!managed && (/^\s*(?:\[{1,2}\s*)?(?:"mcp_servers"|'mcp_servers'|mcp_servers)\s*(?:=|\.\s*(?:"editai_premiere"|'editai_premiere'|editai_premiere)\s*(?:[.\]=]))/m.test(existing) ||
      /^\s*(?:"editai_premiere"|'editai_premiere'|editai_premiere)\s*=/m.test(existing))) {
    throw new Error("Já existe uma configuração para EditAI no Codex. A entrada existente foi preservada.");
  }
  const staging = `${file}.editai-${crypto.randomBytes(8).toString("hex")}.tmp`;
  try {
    const separator = existing ? (existing.endsWith(eol) ? eol : eol + eol) : "";
    const updated = managed
      ? existing.replace(managed, managed.replace(managed.trim(), lines.join(eol)))
      : existing + separator + lines.join(eol) + eol;
    fs.writeFileSync(staging, updated, { flag: "wx", mode: 0o600 });
    if (original === undefined ? fs.existsSync(file) : fs.readFileSync(file, "utf8") !== original) {
      throw new Error("O Codex alterou a configuração. Clique em Conectar ao Codex novamente.");
    }
    if (original !== undefined) {
      try {
        fs.copyFileSync(file, file + ".editai-backup", fs.constants.COPYFILE_EXCL);
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    }
    fs.renameSync(staging, file);
  } finally {
    if (fs.existsSync(staging)) fs.unlinkSync(staging);
  }
  return true;
}

module.exports = { registerCodex };
