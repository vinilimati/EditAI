const presets = {
  natural: { minimumSeconds: 0.65, paddingSeconds: 0.15 },
  ritmado: { minimumSeconds: 0.4, paddingSeconds: 0.1 },
  rapido: { minimumSeconds: 0.25, paddingSeconds: 0.06 }
};

export function mapSilencesToTimeline(intervals, { start, inPoint, outPoint }) {
  return intervals.flatMap(({ startSeconds, endSeconds }) => {
    const from = Math.max(startSeconds, inPoint);
    const to = Math.min(endSeconds, outPoint);
    return to > from ? [{
      startSeconds: start + (from - inPoint),
      endSeconds: start + (to - inPoint)
    }] : [];
  });
}

// Reports candidate removals without changing the media or its timeline.
export function findSilence(channels, sampleRate, { rhythm = "natural", thresholdDb = -42 } = {}) {
  if (!Array.isArray(channels) || !channels.length ||
      !channels.every(channel => channel instanceof Float32Array && channel.length === channels[0].length) ||
      !Number.isSafeInteger(sampleRate) || sampleRate < 1 ||
      !Object.hasOwn(presets, rhythm) || !Number.isFinite(thresholdDb) || thresholdDb > 0) {
    throw new TypeError("Áudio PCM ou parâmetros de silêncio inválidos.");
  }

  const { minimumSeconds, paddingSeconds } = presets[rhythm];
  const length = channels[0].length;
  const windowSize = Math.max(1, Math.round(sampleRate * 0.01));
  const thresholdPower = 10 ** (thresholdDb / 10);
  const minimumSamples = Math.ceil(minimumSeconds * sampleRate);
  const padding = Math.ceil(paddingSeconds * sampleRate);
  const intervals = [];
  let quietStart = null;

  function closeQuietRun(end) {
    if (quietStart === null) return;
    if (end - quietStart >= minimumSamples) {
      const startSample = quietStart + (quietStart === 0 ? 0 : padding);
      const endSample = end - (end === length ? 0 : padding);
      if (endSample > startSample) {
        intervals.push({ startSeconds: startSample / sampleRate, endSeconds: endSample / sampleRate });
      }
    }
    quietStart = null;
  }

  for (let start = 0; start < length; start += windowSize) {
    const end = Math.min(length, start + windowSize);
    const quiet = channels.every(channel => {
      let power = 0;
      for (let i = start; i < end; i++) power += channel[i] ** 2;
      return power / (end - start) <= thresholdPower;
    });
    if (quiet) quietStart ??= start;
    else closeQuietRun(start);
  }
  closeQuietRun(length);
  return intervals;
}
