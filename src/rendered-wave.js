import { findSilence } from "./silence.js";
import { Buffer as WaveBuffer } from "node:buffer";

export function analyzeRenderedWave(fs, file, rhythm, expectedDuration) {
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size;
    if (expectedDuration !== undefined && size > 128 * 1024 * 1024) throw waveRangeError();
    function read(length, offset) {
      const buffer = WaveBuffer.alloc(length);
      if (fs.readSync(fd, buffer, 0, length, offset) !== length) throw new Error("WAV exportado incompleto.");
      return buffer;
    }
    const riff = read(12, 0);
    const container = riff.toString("ascii", 0, 4);
    if (!["RIFF", "RF64", "BW64"].includes(container) || riff.toString("ascii", 8, 12) !== "WAVE") {
      const error = new Error("O arquivo exportado não é RIFF, RF64 nem BW64 com áudio WAVE.");
      error.code = "WAV_CONTAINER_UNSUPPORTED";
      throw error;
    }
    let format;
    let dataOffset;
    let dataBytes;
    let extendedDataBytes;
    for (let offset = 12; offset + 8 <= size;) {
      const header = read(8, offset);
      const type = header.toString("ascii", 0, 4);
      let length = header.readUInt32LE(4);
      offset += 8;
      if (type === "data" && length === 0xffffffff && container !== "RIFF") length = extendedDataBytes;
      if (!Number.isSafeInteger(length)) throw new Error("Tamanho de áudio inválido no WAV.");
      if (offset + length > size) throw new Error("WAV exportado incompleto.");
      if (type === "ds64" && length >= 28) {
        const lengthFields = read(16, offset);
        extendedDataBytes = lengthFields.readUInt32LE(8) + lengthFields.readUInt32LE(12) * 4294967296;
      }
      if (type === "fmt " && length >= 16) format = read(Math.min(length, 40), offset);
      if (type === "data") {
        dataOffset = offset;
        dataBytes = length;
      }
      if (format && dataOffset !== undefined) break;
      offset += length + (length % 2);
    }
    const channels = format?.readUInt16LE(2);
    const hz = format?.readUInt32LE(4);
    const bits = format?.readUInt16LE(14);
    let encoding = format?.readUInt16LE(0);
    if (encoding === 0xfffe && format.length >= 40 && format.readUInt16LE(16) >= 22 &&
        format.subarray(26, 40).toString("hex") === "000000001000800000aa00389b71") {
      encoding = format.readUInt16LE(24);
    }
    const sampleBytes = bits / 8;
    const frameBytes = channels * sampleBytes;
    if (!format || !((encoding === 1 && [16, 24, 32].includes(bits)) || (encoding === 3 && bits === 32)) ||
        !channels || channels > 8 || hz < 100 || hz % 100 || frameBytes !== format.readUInt16LE(12) ||
        !dataBytes || dataBytes % frameBytes !== 0) {
      const error = new Error("O WAV exportado não usa um formato PCM ou float compatível.");
      error.code = "WAV_FORMAT_UNSUPPORTED";
      throw error;
    }
    const frames = dataBytes / frameBytes;
    if (expectedDuration !== undefined && Math.abs(frames / hz - expectedDuration) > 0.12) {
      throw waveRangeError();
    }
    const windowFrames = hz / 100;
    const envelopes = Array.from({ length: channels }, () => new Float32Array(Math.ceil(frames / windowFrames)));
    const blockFrames = windowFrames * 100;
    for (let frame = 0; frame < frames; frame += blockFrames) {
      const count = Math.min(blockFrames, frames - frame);
      const bytes = read(count * frameBytes, dataOffset + frame * frameBytes);
      for (let start = 0; start < count; start += windowFrames) {
        const end = Math.min(start + windowFrames, count);
        for (let channel = 0; channel < channels; channel++) {
          let power = 0;
          for (let n = start; n < end; n++) {
            const offset = n * frameBytes + channel * sampleBytes;
            const sample = encoding === 3 ? bytes.readFloatLE(offset) : bytes.readIntLE(offset, sampleBytes) / (2 ** (bits - 1));
            if (Number.isFinite(sample)) power += sample ** 2;
          }
          envelopes[channel][(frame + start) / windowFrames] = Math.sqrt(power / (end - start));
        }
      }
    }
    const duration = frames / hz;
    return findSilence(envelopes, 100, { rhythm }).map(interval => ({
      ...interval, endSeconds: Math.min(duration, interval.endSeconds)
    }));
  } finally {
    fs.closeSync(fd);
  }
}

function waveRangeError() {
  const error = new Error("O áudio exportado não corresponde ao trecho solicitado. Nenhum marcador foi aplicado.");
  error.code = "WAV_RANGE_MISMATCH";
  return error;
}
