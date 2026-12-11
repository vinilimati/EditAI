import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const host = readFileSync(new URL("../cep/host.jsx", import.meta.url), "utf8");

test("edição organizada cria pasta, importa mídia e altera a faixa, na sequência correta", () => {
  const children = Object.assign([], { numItems: 0 });
  const calls = [];
  let muted = false;
  const rootItem = {
    children,
    createBin(name) {
      const bin = { name, type: 2 };
      children.push(bin);
      children.numItems++;
      return bin;
    }
  };
  const project = {
    documentID: "project-1", rootItem,
    activeSequence: { sequenceID: "seq-1", audioTracks: [{
      setMute(value) { muted = value === 1; }, isMuted() { return muted; }
    }] },
    importFiles(paths, suppress, bin) { calls.push([paths, suppress, bin.name]); return true; }
  };
  const sandbox = { app: { project }, ProjectItemType: { BIN: 2 },
    File: function (file) { this.exists = file !== "C:/missing.mp4"; } };
  runInNewContext(host, sandbox);
  const api = sandbox.EditAI;
  assert.equal(api.projectEditContext(), "ok|project-1");
  assert.match(api.applyProjectEdit("project-1", "createBin", { binName: "Brutos" }), /^ok\|/);
  assert.match(api.applyProjectEdit("project-1", "importMedia", {
    binName: "Brutos", files: ["C:/clip.mp4"]
  }), /^ok\|/);
  assert.equal(children.length, 1);
  assert.deepEqual(calls, [[["C:/clip.mp4"], true, "Brutos"]]);
  assert.match(api.applyProjectEdit("project-1", "importMedia", {
    binName: "Vazia", files: ["C:/missing.mp4"]
  }), /^error\|/);
  assert.equal(children.length, 1);
  assert.match(api.applyProjectEdit("project-1", "setTrackMute", {
    sequenceId: "seq-1", track: 1, muted: true
  }), /^ok\|/);
  assert.equal(muted, true);
  assert.match(api.applyProjectEdit("project-1", "setTrackMute", {
    sequenceId: "seq-2", track: 1, muted: false
  }), /^error\|/);
  assert.equal(muted, true);
  const late = { name: "Original B", start: { seconds: 8 } };
  const early = { name: "Original A", start: { seconds: 3 } };
  project.activeSequence.videoTracks = [{ clips: Object.assign([late, early], { numItems: 2 }) }];
  assert.equal(api.applyProjectEdit("project-1", "renameVideoClips", {
    sequenceId: "seq-1", track: 1, prefix: "Cena"
  }), "ok|2 clipe(s) renomeado(s) na faixa.");
  assert.deepEqual([early.name, late.name], ["Cena 01", "Cena 02"]);
});

test("consulta lacunas considerando a cobertura conjunta das faixas", () => {
  const track = ranges => ({ clips: Object.assign(ranges.map(([start, end]) => ({
    start: { seconds: start }, end: { seconds: end }
  })), { numItems: ranges.length }) });
  const activeSequence = {
    videoTracks: Object.assign([track([[2, 4], [8, 10]])], { numTracks: 1 }),
    audioTracks: Object.assign([track([[3, 6], [9, 12]])], { numTracks: 1 })
  };
  const sandbox = { app: { project: { activeSequence } } };
  runInNewContext(host, sandbox);
  assert.equal(sandbox.EditAI.projectInspection("gaps"), "ok|2\n0|2\n6|8");
});

test("lista mídia offline sem retornar seu caminho local", () => {
  const file = { name: "Áudio | 01", isOffline: () => true, getMediaPath() { throw new Error("path"); } };
  const children = Object.assign([file, { name: "online", isOffline: () => false }], { numItems: 2 });
  const sandbox = { app: { project: { rootItem: { children } } } };
  runInNewContext(host, sandbox);
  assert.equal(sandbox.EditAI.projectInspection("offlineMedia"), "ok|1\n%C3%81udio%20%7C%2001");
});

test("mede conteúdo pelo último clipe e cria um único marcador de duração", () => {
  const markers = [];
  const tracks = [{ clips: [{ end: { seconds: 90 } }] }];
  tracks.numTracks = 1;
  tracks[0].clips.numItems = 1;
  const activeSequence = {
    name: "Montagem | 01", sequenceID: "timeline", end: String(254016000000 * 79900),
    videoTracks: tracks, audioTracks: { numTracks: 0 },
    markers: { createMarker(seconds) { const marker = { seconds }; markers.push(marker); return marker; } }
  };
  const sandbox = { app: { project: { activeSequence, sequences: { numSequences: 2 } } } };
  runInNewContext(host, sandbox);
  assert.equal(sandbox.EditAI.context(), "ok|timeline|90|79900");
  assert.equal(sandbox.EditAI.projectOverview(), "ok|2|1|Montagem%20%7C%2001|90|79900|1|0");
  assert.equal(sandbox.EditAI.applyMarkers("timeline", [[14.18, "Pausa", 27.73]]), "ok");
  assert.deepEqual(markers, [{ seconds: 14.18, name: "Pausa", end: 27.73 }]);
  assert.match(sandbox.EditAI.applyMarkers("timeline", [[76, "Inválido", 91]]), /fora da duração/);
  assert.equal(markers.length, 1);
});

test("limita o render ao intervalo e restaura os pontos após exportar", () => {
  let inPoint = 5;
  let outPoint = 30;
  const exports = [];
  const sequence = {
    sequenceID: "timeline", end: String(254016000000 * 600),
    audioTracks: { numTracks: 1 },
    getInPointAsTime: () => ({ seconds: inPoint }),
    getOutPointAsTime: () => ({ seconds: outPoint }),
    setInPoint(value) { inPoint = value.seconds; },
    setOutPoint(value) { outPoint = value.seconds; },
    exportAsMediaDirect(_file, _preset, mode) { exports.push([mode, inPoint, outPoint]); }
  };
  const sandbox = { app: { project: { activeSequence: sequence } },
    Time: function () {}, File: function () { this.exists = true; } };
  runInNewContext(host, sandbox);
  assert.equal(sandbox.EditAI.renderSequenceAudio("timeline", "a.wav", "a.epr", null, 120, 240), "ok");
  assert.deepEqual(exports, [[1, 120, 240]]);
  assert.deepEqual([inPoint, outPoint], [5, 30]);
  assert.match(sandbox.EditAI.renderSequenceAudio("timeline", "a.wav", "a.epr", null, 0, 600), /até 120 segundos/);
  assert.equal(exports.length, 1);
});

test("isola A2 durante o render e restaura os estados de mudo mesmo em caso de falha", () => {
  const states = [false, true, false];
  const tracks = Object.assign(states.map((_, index) => ({
    isMuted: () => states[index],
    setMute: value => { states[index] = Boolean(value); }
  })), { numTracks: 3 });
  const sequence = {
    sequenceID: "timeline", audioTracks: tracks, end: "2540160000000",
    exportAsMediaDirect(output, preset, range) {
      assert.deepEqual(states, [true, false, true]);
      assert.equal(range, 0);
      throw new Error("Falha de exportação");
    }
  };
  const sandbox = { app: { project: { activeSequence: sequence } } };
  runInNewContext(host, sandbox);
  assert.match(sandbox.EditAI.renderSequenceAudio("timeline", "audio.wav", "audio.epr", 2, 0, 10), /falhou ao exportar/);
  assert.deepEqual(states, [false, true, false]);
});

test("CEP seleciona áudio pelo clipe da timeline, inclusive de um arquivo MP4", () => {
  const clip = {
    projectItem: { getMediaPath: () => "/media/Entrevista.mp4" },
    start: { seconds: 10 }, inPoint: { seconds: 2 }, outPoint: { seconds: 9 },
    isSelected: () => true, getSpeed: () => 1, isSpeedReversed: () => false
  };
  const clips = Object.assign([clip], { numItems: 1 });
  const audioTracks = Object.assign([{ clips }], { numTracks: 1 });
  const sandbox = { app: { project: { activeSequence: { sequenceID: "timeline", audioTracks } } } };
  runInNewContext(host, sandbox);
  assert.equal(sandbox.EditAI.audioSource(), "ok|%2Fmedia%2FEntrevista.mp4|timeline|10|2|9");
});

test("CEP applies a marker after a duration change but checks the active sequence and current bounds", () => {
  const markers = [];
  const sequence = {
    sequenceID: "timeline-1",
    end: String(254016000000 * 12),
    markers: {
      createMarker(seconds) {
        const marker = { seconds };
        markers.push(marker);
        return marker;
      }
    }
  };
  const app = { project: { activeSequence: sequence } };
  const sandbox = { app };
  runInNewContext(host, sandbox);
  const [, id, duration] = sandbox.EditAI.context().split("|");
  const proposed = [[5, "Revisão"]];
  assert.equal(duration, "12");
  sequence.end = String(254016000000 * 8);
  assert.equal(sandbox.EditAI.applyMarkers(id, proposed), "ok");
  assert.deepEqual(markers, [{ seconds: 5, name: "Revisão" }]);
  sequence.end = String(254016000000 * 4);
  assert.match(sandbox.EditAI.applyMarkers(id, proposed), /fora da duração/);
  app.project.activeSequence = { ...sequence, sequenceID: "timeline-2" };
  assert.match(sandbox.EditAI.applyMarkers(id, proposed), /sequência ativa mudou/);
  assert.equal(markers.length, 1);
});

test("backup saves the project and copies it before applying; failure stops the edit", async () => {
  const operations = [];
  let canCopy = false;
  const projectFile = "/projects/Teste%20projeto.prproj";
  const project = {
    path: projectFile,
    save() { operations.push("save"); },
    activeSequence: {
      sequenceID: "timeline",
      end: String(254016000000 * 10),
      markers: { createMarker() { operations.push("marker"); return {}; } }
    }
  };
  const sandbox = {
    app: { project },
    sessionFile: () => "/editai/session.json",
    path: (await import("node:path")).posix,
    crypto: await import("node:crypto"),
    panelLog() {},
    fs: {
      constants: { COPYFILE_EXCL: 1 },
      statSync: () => ({ isFile: () => true, size: 123 }),
      mkdirSync() {},
      copyFileSync(source, target, flags) {
        assert.equal(source, projectFile);
        assert.match(target, /^\/editai\/backups\/Teste%20projeto - /);
        assert.equal(flags, 1);
        operations.push("copy");
        if (!canCopy) throw Object.assign(new Error("Falha"), { code: "EACCES" });
      }
    },
    window: { __adobe_cep__: { evalScript(expression, callback) { callback(runInNewContext(expression, sandbox)); } } }
  };
  runInNewContext(host, sandbox);
  runInNewContext(readFileSync(new URL("../cep/adapter.js", import.meta.url), "utf8"), sandbox);
  const approved = { sequence: "timeline", actions: [{ args: { seconds: 5, name: "Revisão" } }], backup: true };
  await assert.rejects(sandbox.applyMarkers(approved), { code: "PROJECT_BACKUP_FAILED" });
  assert.deepEqual(operations, ["save", "copy"]);
  canCopy = true;
  await sandbox.applyMarkers(approved);
  assert.deepEqual(operations, ["save", "copy", "save", "copy", "marker"]);
});
