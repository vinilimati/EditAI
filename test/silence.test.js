import assert from "node:assert/strict";
import test from "node:test";
import { findSilence, mapSilencesToTimeline } from "../src/silence.js";

test("mapeia as pausas para a timeline e ignora trechos fora do recorte", () => {
  assert.deepEqual(mapSilencesToTimeline([
    { startSeconds: 0, endSeconds: 1 },
    { startSeconds: 2, endSeconds: 4 },
    { startSeconds: 5, endSeconds: 7 }
  ], { start: 10, inPoint: 3, outPoint: 6 }), [
    { startSeconds: 10, endSeconds: 11 },
    { startSeconds: 12, endSeconds: 13 }
  ]);
});

test("detecta pausa entre falas e preserva margem nos dois lados", () => {
  const audio = new Float32Array(2000);
  audio.fill(0.5, 0, 500);
  audio.fill(0.5, 1500);
  assert.deepEqual(findSilence([audio], 1000), [{ startSeconds: 0.65, endSeconds: 1.35 }]);
});

test("usa o ritmo escolhido e protege áudio presente em outro canal", () => {
  const audio = new Float32Array(1000).fill(0.5);
  audio.fill(0, 300, 600);
  assert.deepEqual(findSilence([audio], 1000), []);
  const options = { rhythm: "rapido" };
  assert.deepEqual(findSilence([audio], 1000, options), [{ startSeconds: 0.36, endSeconds: 0.54 }]);
  assert.deepEqual(findSilence([audio, new Float32Array(1000).fill(0.5)], 1000, options), []);
});
