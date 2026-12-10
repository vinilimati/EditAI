function configureClaude(file, runtime, fs, path, crypto) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let original;
  try {
    original = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const config = original === undefined ? {} : JSON.parse(original.replace(/^\uFEFF/, ""));
  const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
  if (!isObject(config) || (config.mcpServers !== undefined && !isObject(config.mcpServers))) {
    throw new Error("O arquivo de configuração MCP do Claude tem um formato inesperado.");
  }
  const command = path.join(runtime, "node.exe");
  const server = path.join(runtime, "server.cjs");
  if (![command, server, path.join(runtime, "bridge.cjs")].every(item => fs.existsSync(item))) {
    throw new Error("Arquivos do conector ausentes. Reinstale o EditAI.");
  }
  const previous = config.mcpServers?.["editai-premiere"];
  if (previous?.command === command && previous?.args?.length === 1 && previous.args[0] === server) {
    return false;
  }
  config.mcpServers = { ...config.mcpServers, "editai-premiere": { command, args: [server] } };
  const staging = `${file}.editai-${crypto.randomBytes(8).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(staging, JSON.stringify(config, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    if (original !== undefined) {
      if (fs.readFileSync(file, "utf8") !== original) {
        throw new Error("O Claude alterou a configuração. Clique em Conectar ao Claude novamente.");
      }
      try {
        fs.copyFileSync(file, `${file}.editai-backup`, fs.constants.COPYFILE_EXCL);
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
    } else if (fs.existsSync(file)) {
      throw new Error("O Claude criou a configuração. Clique em Conectar ao Claude novamente.");
    }
    fs.renameSync(staging, file);
  } finally {
    if (fs.existsSync(staging)) fs.unlinkSync(staging);
  }
  return true;
}

module.exports = { configureClaude };
