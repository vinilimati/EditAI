function logDirectory() {
  const paths = require("path");
  const resolveSession = typeof sessionFile === "function" ? sessionFile : require("./bridge.cjs").sessionFile;
  return paths.join(paths.dirname(resolveSession()), "logs");
}

function writeDiagnostic(source, event, code) {
  const files = require("fs");
  const paths = require("path");
  const directory = logDirectory();
  const file = paths.join(directory, source + ".jsonl");
  try {
    files.mkdirSync(directory, { recursive: true, mode: 0o700 });
    if (files.existsSync(file) && files.statSync(file).size >= 256 * 1024) {
      files.renameSync(file, file + ".previous");
    }
    const entry = { time: new Date().toISOString(), source, event };
    if (typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code)) entry.code = code;
    files.appendFileSync(file, JSON.stringify(entry) + "\n", { mode: 0o600 });
  } catch {
    // Logging should never interrupt a request.
  }
}

module.exports = { writeDiagnostic };
