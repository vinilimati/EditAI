let silenceJob;

function readAudioPreset(file) {
  if (typeof file !== "string" || !/\.epr$/i.test(file)) throw new Error("Selecione um preset .epr.");
  const info = fs.statSync(file);
  if (!info.isFile() || info.size < 1 || info.size > 1024 * 1024) throw new Error("Preset .epr inválido.");
  const data = fs.readFileSync(file, "utf8");
  if (!/<DoVideo>\s*false\s*<\/DoVideo>/i.test(data) || !/<DoAudio>\s*true\s*<\/DoAudio>/i.test(data) ||
      !/<ExporterFileType>\s*1463899717\s*<\/ExporterFileType>/i.test(data)) {
    throw new Error("O preset deve exportar apenas áudio no formato WAV.");
  }
  return file;
}

field("audio-preset").addEventListener("click", () => {
  const result = field("audio-preset-status");
  try {
    const selected = window.cep.fs.showOpenDialog(false, false, "Escolha um preset WAV do Adobe", "", ["epr"]);
    if (selected.err) throw new Error("O Premiere não conseguiu abrir o seletor de arquivos.");
    if (!selected.data?.length) return;
    const preset = readAudioPreset(selected.data[0]);
    window.localStorage.setItem("editai:audio-preset", preset);
    result.textContent = `Preset configurado: ${path.basename(preset)}`;
  } catch (error) {
    result.textContent = error.code ? "Não foi possível ler o preset selecionado." : error.message;
  }
});

try {
  const previous = window.localStorage.getItem("editai:audio-preset");
  if (previous) field("audio-preset-status").textContent = `Preset configurado: ${path.basename(readAudioPreset(previous))}`;
} catch { /* A missing preset can be selected again. */ }

function silenceJobStatus(jobId) {
  if (!silenceJob || silenceJob.bridge !== connection || (jobId && silenceJob.id !== jobId)) {
    throw new Error("Análise não encontrada nesta sessão.");
  }
  if (silenceJob.error) return JSON.stringify({ status: "failed", jobId: silenceJob.id, error: silenceJob.error });
  return JSON.stringify(silenceJob.result || { status: "running", jobId: silenceJob.id,
    instruction: "Consulte consultar_analise_silencios_premiere após alguns segundos. Não inicie outra análise." });
}

function analyzePremiereSilence(args = {}) {
  if (args?.jobId) return silenceJobStatus(args.jobId);
  const rhythm = args?.rhythm ?? "natural";
  const track = args?.audioTrack ?? null;
  const mark = args?.mark === true;
  const start = args?.startSeconds ?? 0;
  const requestedEnd = args?.endSeconds ?? null;
  if (!["natural", "ritmado", "rapido"].includes(rhythm)) throw new Error("Ritmo inválido.");
  if (track !== null && (!Number.isSafeInteger(track) || track < 1)) throw new Error("Informe a faixa como um número: A2 = 2.");
  if (!Number.isFinite(start) || start < 0 ||
      (requestedEnd !== null && (!Number.isFinite(requestedEnd) || requestedEnd <= start || requestedEnd - start > 120))) {
    throw new Error("Informe um intervalo válido de até 120 segundos.");
  }
  const key = JSON.stringify([rhythm, track, mark, start, requestedEnd]);
  if (silenceJob?.bridge === connection && silenceJob &&
      ((!silenceJob.result && !silenceJob.error) || (silenceJob.key === key && args?.reprocess !== true))) {
    return silenceJobStatus();
  }
  if (busy) throw new Error("Já existe uma operação em andamento.");
  if (field("read-only").checked && (track !== null || mark)) {
    throw new Error("Em Somente leitura, analise a mixagem sem isolar faixas nem criar marcadores.");
  }
  if (mark && proposal) throw new Error("Resolva a proposta de edição pendente antes de marcar pausas.");

  const job = { id: crypto.randomBytes(12).toString("hex"), bridge: connection, key };
  silenceJob = job;
  busy = true;
  void runSilenceRender(job, { rhythm, track, mark, start, requestedEnd });
  return silenceJobStatus();
}

async function runSilenceRender(job, { rhythm, track, mark, start, requestedEnd }) {
  const active = () => connection === job.bridge && Boolean(connection);
  panelLog("silence_analysis_started");
  let directory;
  let file;
  try {
    const { sequence, duration, reportedDuration } = await readSequence();
    const end = requestedEnd ?? Math.min(duration, start + 120);
    if (start >= end || end > duration) throw new Error("O intervalo solicitado está fora da sequência.");
    if (field("read-only").checked && (start > 0 || end < duration)) {
      throw new Error("A análise parcial precisa ajustar temporariamente os pontos de entrada e saída. Desative Somente leitura para prosseguir.");
    }
    if (!active()) throw new Error("Conexão interrompida.");
    const configured = window.localStorage.getItem("editai:audio-preset");
    const presetMessage = "No EditAI, abra Opções avançadas → Selecionar preset de áudio e escolha um .epr WAV do Adobe.";
    if (!configured) throw new Error(presetMessage);
    let preset;
    try { preset = readAudioPreset(configured); }
    catch { throw new Error(presetMessage); }
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "editai-audio-"));
    file = path.join(directory, "sequence.wav");
    const parameters = JSON.stringify([sequence, file, preset, track, start, end]).slice(1, -1)
      .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    panelLog("silence_audio_render_started");
    await cepCall(`EditAI.renderSequenceAudio(${parameters})`);
    if (!active()) throw new Error("Conexão interrompida.");
    panelLog("silence_audio_decoding");
    const intervals = analyzeRenderedWave(fs, file, rhythm, end - start)
      .map(interval => ({ startSeconds: start + interval.startSeconds, endSeconds: Math.min(end, start + interval.endSeconds) }))
      .filter(interval => interval.startSeconds < interval.endSeconds);
    panelLog("silence_analysis_completed");
    let marking;
    if (mark && intervals.length) {
      if (intervals.length > 100) throw new Error("Mais de 100 pausas detectadas. Consulte os intervalos sem criar marcadores.");
      const current = await readSequence();
      if (!active() || current.sequence !== sequence || current.duration !== duration) {
        throw new Error("A conexão ou a sequência mudou durante a análise.");
      }
      const actions = intervals.map((interval, index) => ({
        args: { seconds: interval.startSeconds, endSeconds: interval.endSeconds, name: `Silêncio ${index + 1}` }
      }));
      marking = await publishMarkerPlan({ sequence, actions }, active);
    }
    job.result = { status: "completed", timeReference: "timeline da sequência",
      analyzedRange: { startSeconds: start, endSeconds: end }, sequenceDuration: duration,
      reportedSequenceDuration: Number.isFinite(reportedDuration) ? reportedDuration : undefined,
      nextStartSeconds: end < duration ? end : null,
      audioTrack: track, rhythm, totalIntervals: intervals.length, intervals: intervals.slice(0, 100), marking };
  } catch (error) {
    panelLog("silence_analysis_failed", error.code || "AUDIO_RENDER_ANALYSIS_FAILED");
    job.error = !error.code || ["PREMIERE_REJECTED", "WAV_FORMAT_UNSUPPORTED", "WAV_RANGE_MISMATCH", "WAV_CONTAINER_UNSUPPORTED"].includes(error.code)
      ? error.message : "Falha ao renderizar ou ler o áudio temporário. Consulte a atividade no painel.";
    if (active()) status(job.error);
  } finally {
    try {
      if (file && fs.existsSync(file)) fs.unlinkSync(file);
      if (directory) fs.rmdirSync(directory);
    } catch {
      panelLog("silence_temp_cleanup_failed", "TEMP_CLEANUP_FAILED");
    }
    busy = false;
  }
}
