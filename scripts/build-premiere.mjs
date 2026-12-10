import { copyFile, mkdir, readFile, unlink, writeFile } from "node:fs/promises";

const cep = process.argv.includes("--cep");
const output = new URL(cep ? "../dist/cep/" : "../dist/premiere/", import.meta.url);
await Promise.all((cep ? ["CSXS/", "client/", "host/", "connect/"] : ["./"]).map(
  folder => mkdir(new URL(folder, output), { recursive: true })
));
const files = cep
  ? [["cep/CSXS/manifest.xml", "CSXS/manifest.xml"], ["cep/host.jsx", "host/main.jsx"], ["cep/index.html", "client/index.html"]]
  : [["premiere/manifest.json", "manifest.json"], ["premiere/index.html", "index.html"]];
for (const [source, destination] of files) {
  await copyFile(new URL(`../${source}`, import.meta.url), new URL(destination, output));
}
if (cep) {
  for (const oldFile of ["index.html", "panel.js", "host.jsx", "EditAI-Claude.mcpb", "presets/audio-export.epr"]) {
    try {
      await unlink(new URL(oldFile, output));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const parts = await Promise.all(["mcp/bridge.cjs", "mcp/diagnostics.cjs", "mcp/codex-config.cjs", "cep/adapter.js", "cep/mcp-panel.js", "src/silence.js", "mcp/silence-tool.cjs", "cep/silence-action.js", "src/rendered-wave.js"].map(
    file => readFile(new URL(`../${file}`, import.meta.url), "utf8")
  ));
  parts[0] = parts[0].replace("module.exports = { sessionFile };", "");
  parts[1] = parts[1].replace("module.exports = { writeDiagnostic };", "");
  parts[2] = parts[2].replace("module.exports = { registerCodex };", "");
  parts[5] = parts[5].replace(/^export function /gm, "function ");
  parts[6] = parts[6].replace(/^module\.exports = .*;$/m, "");
  parts[8] = parts[8].replace(/^import .*\n/gm, "").replace(/^export function /m, "function ");
  parts[8] = 'const WaveBuffer = require("buffer").Buffer;\n' + parts[8];
  await writeFile(new URL("client/panel.js", output), parts.join("\n"));
} else {
const planner = await readFile(new URL("../src/planner.js", import.meta.url), "utf8");
const panel = await readFile(new URL("../premiere/panel.js", import.meta.url), "utf8");
const adapter = await readFile(new URL("../premiere/adapter.js", import.meta.url), "utf8");
await writeFile(new URL("panel.js", output), [
  planner.replace("export async function planEdit", "async function planEdit"), adapter, panel
].join("\n"));
}
