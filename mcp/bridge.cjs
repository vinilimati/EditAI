const path = require("path");
const os = require("os");

function sessionFile() {
  const root = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(root, "EditAI", "mcp-session.json");
}

module.exports = { sessionFile };
