var EditAI = {
    projectEditContext: function () {
        var project = app.project;
        if (!project || !project.documentID) return "error|Abra um projeto do Premiere.";
        return "ok|" + encodeURIComponent(String(project.documentID));
    },

    applyProjectEdit: function (projectId, operation, args) {
        var project = app.project;
        if (!project || String(project.documentID) !== projectId) return "error|O projeto ativo mudou.";
        try {
            if (operation === "createBin" || operation === "importMedia") {
                var root = project.rootItem;
                var target = root;
                if (args.binName) {
                    for (var i = 0; i < root.children.numItems; i++) {
                        var item = root.children[i];
                        if (item.type === ProjectItemType.BIN && item.name === args.binName) {
                            target = item;
                            break;
                        }
                    }
                }
                if (operation === "importMedia") {
                    for (var f = 0; f < args.files.length; f++) {
                        if (!(new File(args.files[f])).exists) return "error|Um dos arquivos informados não existe.";
                    }
                }
                if (args.binName && target === root) {
                    target = root.createBin(args.binName);
                    if (!target) return "error|O Premiere não criou a pasta.";
                }
                if (operation === "createBin") return "ok|Pasta disponível no projeto.";
                if (!project.importFiles(args.files, true, target, false)) {
                    return "error|O Premiere não confirmou a importação. Confira se houve importação parcial.";
                }
                return "ok|Importação concluída.";
            }
            if (operation === "createSequenceFromBin") {
                var bins = project.rootItem.children;
                var sourceBin = null;
                for (var b = 0; b < bins.numItems; b++) {
                    if (bins[b].type === ProjectItemType.BIN && bins[b].name === args.binName) {
                        if (sourceBin) return "error|Há mais de uma pasta com esse nome na raiz.";
                        sourceBin = bins[b];
                    }
                }
                if (!sourceBin) return "error|A pasta de origem não existe na raiz do projeto.";
                for (var s = 0; s < project.sequences.numSequences; s++) {
                    if (project.sequences[s].name === args.sequenceName) {
                        return "error|Já existe uma sequência com esse nome.";
                    }
                }
                var clips = [];
                for (var m = 0; m < sourceBin.children.numItems; m++) {
                    var media = sourceBin.children[m];
                    if (media.type === ProjectItemType.CLIP && !media.isSequence() && !media.isOffline()) clips.push(media);
                }
                if (!clips.length) return "error|A pasta não contém clipes online.";
                clips.sort(function (a, b) {
                    return a.name === b.name ? 0 : a.name < b.name ? -1 : 1;
                });
                var created = project.createNewSequenceFromClips(args.sequenceName, clips, sourceBin);
                if (!created || !created.sequenceID) return "error|O Premiere não confirmou a criação da sequência.";
                return "ok|Sequência criada com " + clips.length + " clipe(s) em ordem de nome.";
            }
            if (operation === "setTrackMute") {
                var sequence = project.activeSequence;
                if (!sequence || String(sequence.sequenceID) !== args.sequenceId) return "error|A sequência ativa mudou.";
                var track = sequence.audioTracks[args.track - 1];
                if (!track) return "error|A faixa de áudio não existe.";
                track.setMute(args.muted ? 1 : 0);
                if (Boolean(track.isMuted()) !== args.muted) return "error|O Premiere não confirmou o estado da faixa.";
                return args.muted ? "ok|Faixa silenciada." : "ok|Áudio da faixa reativado.";
            }
            if (operation === "renameVideoClips") {
                var timeline = project.activeSequence;
                if (!timeline || String(timeline.sequenceID) !== args.sequenceId) return "error|A sequência ativa mudou.";
                var video = timeline.videoTracks[args.track - 1];
                if (!video || !video.clips.numItems || video.clips.numItems > 100) {
                    return "error|A faixa deve conter de 1 a 100 clipes.";
                }
                var ordered = [];
                for (var c = 0; c < video.clips.numItems; c++) ordered.push(video.clips[c]);
                ordered.sort(function (a, b) { return a.start.seconds - b.start.seconds; });
                for (var n = 0; n < ordered.length; n++) {
                    ordered[n].name = args.prefix + " " + (n < 9 ? "0" : "") + (n + 1);
                }
                return "ok|" + ordered.length + " clipe(s) renomeado(s) na faixa.";
            }
            return "error|Operação de projeto desconhecida.";
        } catch (error) {
            return "error|O Premiere não concluiu a edição. Confira o projeto antes de tentar novamente.";
        }
    },

    context: function () {
        var sequence = app.project && app.project.activeSequence;
        if (!sequence) return "error|Abra uma sequência no Premiere.";
        return "ok|" + sequence.sequenceID + "|" + EditAI.contentEnd(sequence) + "|" + Number(sequence.end) / 254016000000;
    },

    projectOverview: function () {
        var project = app.project;
        if (!project || !project.sequences) return "error|Abra um projeto no Premiere.";
        var active = project.activeSequence;
        return "ok|" + project.sequences.numSequences + "|" + (active ? "1" : "0") +
            "|" + encodeURIComponent(active ? active.name : "") +
            "|" + (active ? EditAI.contentEnd(active) : "") +
            "|" + (active ? Number(active.end) / 254016000000 : "") +
            "|" + (active ? active.videoTracks.numTracks : "") +
            "|" + (active ? active.audioTracks.numTracks : "");
    },

    projectInspection: function (view) {
        var project = app.project;
        if (!project) return "error|Abra um projeto no Premiere.";
        var rows = [];
        var total = 0;
        function add(row) {
            total++;
            if (rows.length < 100) rows.push(row.join("|"));
        }
        function safeTime(value) {
            return value && isFinite(value.seconds) ? value.seconds : "";
        }
        if (view === "sequences") {
            var active = project.activeSequence;
            for (var s = 0; s < project.sequences.numSequences; s++) {
                var sequence = project.sequences[s];
                add([encodeURIComponent(sequence.name), sequence.sequenceID,
                    active && String(active.sequenceID) === String(sequence.sequenceID) ? "1" : "0"]);
            }
        } else if (view === "offlineMedia") {
            var containers = [project.rootItem];
            while (containers.length) {
                var current = containers.pop();
                if (typeof current.isOffline === "function" && current.isOffline()) {
                    add([encodeURIComponent(current.name)]);
                }
                var children = current.children;
                for (var i = 0; children && i < children.numItems; i++) containers.push(children[i]);
            }
        } else {
            var timeline = project.activeSequence;
            if (!timeline) return "error|Abra uma sequência no Premiere.";
            if (view === "markers") {
                var collection = timeline.markers;
                var marker = collection.getFirstMarker();
                while (marker) {
                    add([encodeURIComponent(marker.name || ""), safeTime(marker.start), safeTime(marker.end),
                        encodeURIComponent(marker.comments || "")]);
                    marker = collection.getNextMarker(marker);
                }
            } else if (view === "gaps") {
                var clips = [];
                var groups = [timeline.videoTracks, timeline.audioTracks];
                for (var group = 0; group < groups.length; group++) {
                    var tracks = groups[group];
                    for (var t = 0; tracks && t < tracks.numTracks; t++) {
                        var items = tracks[t].clips;
                        for (var c = 0; items && c < items.numItems; c++) {
                            var start = safeTime(items[c].start);
                            var end = safeTime(items[c].end);
                            if (start !== "" && end !== "" && end > start) clips.push([Math.max(0, start), end]);
                        }
                    }
                }
                clips.sort(function (a, b) { return a[0] - b[0]; });
                var cursor = 0;
                for (var j = 0; j < clips.length; j++) {
                    if (clips[j][0] > cursor + 0.00001) add([cursor, clips[j][0]]);
                    cursor = Math.max(cursor, clips[j][1]);
                }
            } else {
                return "error|Consulta de projeto desconhecida.";
            }
        }
        return "ok|" + total + "\n" + rows.join("\n");
    },

    contentEnd: function (sequence) {
        var groups = [sequence.videoTracks, sequence.audioTracks];
        var end = 0;
        for (var g = 0; g < groups.length; g++) {
            var tracks = groups[g];
            for (var t = 0; tracks && t < tracks.numTracks; t++) {
                var track = tracks[t];
                var clips = track && track.clips;
                for (var c = 0; clips && c < clips.numItems; c++) {
                    var clipEnd = Number(clips[c].end.seconds);
                    if (isFinite(clipEnd) && clipEnd > end) end = clipEnd;
                }
            }
        }
        return end > 0 ? end : Number(sequence.end) / 254016000000;
    },

    renderSequenceAudio: function (sequenceId, output, preset, trackNumber, start, end) {
        var sequence = app.project && app.project.activeSequence;
        if (!sequence || String(sequence.sequenceID) !== sequenceId) return "error|A sequência ativa mudou.";
        var tracks = sequence.audioTracks;
        if (!tracks.numTracks) return "error|A sequência não tem faixas de áudio.";
        if (trackNumber !== null && (trackNumber < 1 || trackNumber > tracks.numTracks)) {
            return "error|A faixa de áudio solicitada não existe na sequência.";
        }
        var states = [];
        var failure = "";
        var previousIn;
        var previousOut;
        var restoreRange = false;
        try {
            var duration = EditAI.contentEnd(sequence);
            if (typeof start !== "number" || typeof end !== "number" || !isFinite(start) ||
                !isFinite(end) || start < 0 || end <= start || end > duration || end - start > 120) {
                return "error|O intervalo de exportação deve ter até 120 segundos e estar dentro da sequência.";
            }
            var area = 0;
            if (start > 0 || end < Number(sequence.end) / 254016000000) {
                previousIn = sequence.getInPointAsTime();
                previousOut = sequence.getOutPointAsTime();
                if (!previousIn || !previousOut || !isFinite(previousIn.seconds) || !isFinite(previousOut.seconds)) {
                    return "error|O Premiere não conseguiu ler os pontos de entrada e saída existentes.";
                }
                var nextIn = new Time();
                var nextOut = new Time();
                nextIn.seconds = start;
                nextOut.seconds = end;
                restoreRange = true;
                setEditAIRange(sequence, nextIn, nextOut);
                var actualIn = sequence.getInPointAsTime().seconds;
                var actualOut = sequence.getOutPointAsTime().seconds;
                if (!isFinite(actualIn) || !isFinite(actualOut) || Math.abs(actualIn - start) > 0.06 ||
                    Math.abs(actualOut - end) > 0.06) {
                    throw new Error("O Premiere não aceitou o intervalo. A exportação foi cancelada.");
                }
                area = 1;
            }
            if (trackNumber !== null) {
                for (var i = 0; i < tracks.numTracks; i++) states[i] = tracks[i].isMuted();
                for (var j = 0; j < states.length; j++) tracks[j].setMute(j === trackNumber - 1 ? 0 : 1);
            }
            sequence.exportAsMediaDirect(output, preset, area);
            if (!(new File(output)).exists) failure = "O Premiere não gerou o áudio da sequência.";
        } catch (error) {
            failure = error.message === "O Premiere não aceitou o intervalo. A exportação foi cancelada."
                ? error.message : "O Premiere falhou ao exportar o áudio.";
        } finally {
            for (var k = 0; k < states.length; k++) {
                try { tracks[k].setMute(states[k] ? 1 : 0); }
                catch (restoreError) { failure = "Falha ao restaurar o estado das faixas. Confira o mudo na timeline."; }
            }
            if (restoreRange) {
                try { setEditAIRange(sequence, previousIn, previousOut); }
                catch (restoreRangeError) { failure = "O Premiere não restaurou os pontos de entrada e saída. Confira a timeline."; }
            }
        }
        return failure ? "error|" + failure : "ok";
    },

    audioSource: function () {
        var sequence = app.project && app.project.activeSequence;
        if (!sequence) return "error|Abra uma sequência no Premiere.";
        var selected = [];
        var candidates = [];
        for (var i = 0; i < sequence.audioTracks.numTracks; i++) {
            var clips = sequence.audioTracks[i].clips;
            for (var j = 0; j < clips.numItems; j++) {
                var clip = clips[j];
                var item = clip.projectItem;
                var file = item && item.getMediaPath();
                if (!file) continue;
                var source = { clip: clip, file: file };
                candidates.push(source);
                if (clip.isSelected()) selected.push(source);
            }
        }
        var choices = selected.length ? selected : candidates;
        if (!choices.length) return "error|Não encontrei um clipe de áudio com arquivo de origem na sequência.";
        if (choices.length > 1) return "error|Há mais de um clipe de áudio. Selecione exatamente um na timeline.";
        var chosen = choices[0];
        var trackItem = chosen.clip;
        if (trackItem.getSpeed() !== 1 || trackItem.isSpeedReversed()) {
            return "error|A análise na timeline requer um clipe de áudio em velocidade normal.";
        }
        return "ok|" + encodeURIComponent(chosen.file) + "|" + encodeURIComponent(String(sequence.sequenceID)) +
            "|" + trackItem.start.seconds + "|" + trackItem.inPoint.seconds + "|" + trackItem.outPoint.seconds;
    },

    saveForBackup: function (sequenceId, projectId) {
        var project = app.project;
        var sequence = project && project.activeSequence;
        if (!project || (projectId && String(project.documentID) !== projectId) ||
            (sequenceId !== null && (!sequence || String(sequence.sequenceID) !== sequenceId))) {
            return "error|A sequência ativa mudou. Faça um novo pedido.";
        }
        if (!project.path || !/\.prproj$/i.test(project.path)) {
            return "error|Salve o projeto como um .prproj local antes de criar um backup.";
        }
        try {
            var result = project.save();
            if (result === false || (typeof result === "number" && result !== 0)) {
                return "error|O Premiere não conseguiu salvar o projeto para o backup.";
            }
            return "ok|" + encodeURIComponent(String(project.path));
        } catch (error) {
            return "error|O Premiere não conseguiu salvar o projeto para o backup.";
        }
    },

    applyMarkers: function (sequenceId, entries, savedProjectPath) {
        var sequence = app.project && app.project.activeSequence;
        if (!sequence || String(sequence.sequenceID) !== sequenceId ||
            (savedProjectPath && String(app.project.path) !== savedProjectPath)) {
            return "error|A sequência ativa mudou. Abra a sequência original e faça um novo pedido.";
        }
        var duration = EditAI.contentEnd(sequence);
        if (!(duration > 0) || !isFinite(duration)) return "error|Não foi possível ler a duração da sequência.";
        for (var i = 0; i < entries.length; i++) {
            if (typeof entries[i][0] !== "number" || !isFinite(entries[i][0]) ||
                entries[i][0] < 0 || entries[i][0] >= duration ||
                typeof entries[i][1] !== "string" || entries[i][1].length > 120 ||
                (entries[i][2] != null && (typeof entries[i][2] !== "number" || !isFinite(entries[i][2]) ||
                    entries[i][2] <= entries[i][0] || entries[i][2] > duration))) {
                return "error|O marcador está fora da duração atual da sequência ou tem nome inválido.";
            }
        }
        var markers = sequence.markers;
        var created = 0;
        try {
            for (var j = 0; j < entries.length; j++) {
                var marker = markers.createMarker(entries[j][0]);
                if (!marker) throw new Error("O Premiere recusou o marcador.");
                created++;
                marker.name = entries[j][1];
                if (entries[j][2] != null) marker.end = entries[j][2];
            }
        } catch (error) {
            return "error|Falha ao aplicar o plano. Marcadores criados: " + created + ".";
        }
        return "ok";
    }
};

function setEditAIRange(sequence, first, last) {
    if (first.seconds > sequence.getOutPointAsTime().seconds) {
        sequence.setOutPoint(last);
        sequence.setInPoint(first);
    } else {
        sequence.setInPoint(first);
        sequence.setOutPoint(last);
    }
}
