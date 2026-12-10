const ppro = require("premierepro");
const providerFetch = (...args) => globalThis.fetch(...args);

async function readSequence() {
  const project = await ppro.Project.getActiveProject();
  const sequence = await project?.getActiveSequence();
  if (!sequence) throw new Error("Abra uma sequência no Premiere.");
  const duration = (await sequence.getEndTime()).seconds;
  if (!(duration > 0)) throw new Error("A sequência precisa ter conteúdo.");
  return { project, sequence: sequence.guid.toString(), hostSequence: sequence, duration };
}

async function applyMarkers(approved) {
  const { project, sequence, hostSequence, duration } = await readSequence();
  if (sequence !== approved.sequence || duration !== approved.duration) {
    throw new Error("A sequência mudou. Gere uma nova prévia.");
  }
  const markers = await ppro.Markers.getMarkers(hostSequence);
  let applied = false;
  project.lockedAccess(() => {
    applied = project.executeTransaction(transaction => {
      for (const { args } of approved.actions) {
        transaction.addAction(markers.createAddMarkerAction(
          args.name, ppro.Marker.MARKER_TYPE_COMMENT,
          ppro.TickTime.createWithSeconds(args.seconds), ppro.TickTime.TIME_ZERO, ""
        ));
      }
    }, "EditAI: adicionar marcadores");
  });
  if (!applied) throw new Error("O Premiere recusou a criação dos marcadores.");
}
