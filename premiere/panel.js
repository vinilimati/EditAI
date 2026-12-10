const field = id => document.getElementById(id);
let pending;

const markerActions = {
  marker: {
    description: "Adiciona um marcador de comentário à sequência. args: {seconds: número em segundos desde o início, name: texto curto}.",
    validate(args, context) {
      if (!Number.isFinite(args?.seconds) || args.seconds < 0 || args.seconds >= context.duration ||
          typeof args.name !== "string" || !args.name.trim() || args.name.length > 120) {
        throw new Error("Marcador inválido ou fora da sequência.");
      }
      return { seconds: args.seconds, name: args.name.trim() };
    }
  }
};

function updateProvider() {
  const local = field("provider").value === "ollama";
  field("key-label").style.display = local ? "none" : "block";
  field("key").style.display = local ? "none" : "block";
  field("key").value = "";
}

field("provider").addEventListener("change", updateProvider);
updateProvider();

async function run(operation) {
  field("plan").disabled = true;
  field("apply").disabled = true;
  try {
    await operation();
  } catch (error) {
    field("status").textContent = error.message || String(error);
  } finally {
    field("plan").disabled = false;
    field("apply").disabled = !pending;
  }
}

field("plan").addEventListener("click", () => run(async () => {
  pending = undefined;
  field("preview").textContent = "";
  field("status").textContent = "Gerando prévia…";
  const options = {
    provider: field("provider").value,
    model: field("model").value,
    apiKey: field("key").value,
    prompt: field("prompt").value
  };
  const { sequence, duration } = await readSequence();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let plan;
  try {
    plan = await planEdit({
      ...options, context: { duration }, actions: markerActions,
      signal: controller.signal, fetchImpl: providerFetch
    });
  } finally {
    clearTimeout(timeout);
  }
  field("preview").textContent = [
    plan.summary,
    ...plan.actions.map(({ args }) => `${args.seconds} s · ${args.name}`)
  ].join("\n");
  if (plan.actions.length) pending = { sequence, duration, actions: plan.actions };
  field("status").textContent = pending ? "Revise os marcadores antes de aplicar." : "Nenhum marcador proposto.";
}));

field("apply").addEventListener("click", () => run(async () => {
  const approved = pending;
  pending = undefined;
  if (!approved) throw new Error("Gere uma prévia primeiro.");
  await applyMarkers(approved);
  field("status").textContent = `${approved.actions.length} marcador(es) aplicado(s).`;
  field("preview").textContent = "";
}));
