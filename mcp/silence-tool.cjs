const silenceTool = {
  name: "analisar_silencios_premiere",
  description: "Analisa pausas em até 120 segundos da mixagem ou de uma faixa (audioTrack=2 para A2). Sem intervalo, analisa os primeiros 120 segundos. Para outros trechos, informe startSeconds e endSeconds. Consulte o resultado com consultar_analise_silencios_premiere. Informe ao usuário o intervalo efetivamente analisado; nunca diga que analisou toda a sequência se o resultado informar nextStartSeconds. Use mark=true só quando pedido.",
  inputSchema: {
    type: "object", additionalProperties: false,
    properties: {
      rhythm: { type: "string", enum: ["natural", "ritmado", "rapido"] },
      audioTrack: { type: "integer", minimum: 1, description: "Faixa de áudio, a partir de 1. Omitir para a mixagem da sequência." },
      startSeconds: { type: "number", minimum: 0 },
      endSeconds: { type: "number", minimum: 0, description: "Fim do trecho na timeline, até 120 segundos depois do início." },
      jobId: { type: "string", description: "Identificador devolvido pelo início de uma análise. Use sozinho para consultar." },
      reprocess: { type: "boolean", description: "Inicia novo render após o término, mesmo para um pedido idêntico. Use só quando o usuário pedir nova análise." },
      mark: { type: "boolean", default: false, description: "Criar marcadores na sequência para as pausas detectadas." }
    }
  }
};

const silenceStatusTool = {
  name: "consultar_analise_silencios_premiere",
  description: "Recupera o andamento, o resultado ou o motivo de falha da última análise de silêncios sem iniciar exportação.",
  inputSchema: { type: "object", additionalProperties: false, properties: { jobId: { type: "string" } } }
};

const projectTool = {
  name: "consultar_projeto_premiere",
  description: "Consulta o projeto sem editar. Informe view: overview para o resumo, sequences para as sequências, offlineMedia para mídia indisponível, markers para marcadores da sequência ativa ou gaps para lacunas em que não há clipes em nenhuma faixa.",
  inputSchema: {
    type: "object",
    properties: { view: { type: "string", enum: ["overview", "sequences", "offlineMedia", "markers", "gaps"] } },
    additionalProperties: false
  }
};

const markerBatchTool = {
  name: "propor_marcadores_premiere",
  description: "Cria um lote de marcadores na sequência ativa em uma única edição.",
  inputSchema: {
    type: "object", additionalProperties: false, required: ["markers"],
    properties: {
      markers: { type: "array", minItems: 1, maxItems: 100, items: {
        type: "object", additionalProperties: false, required: ["name", "seconds"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: 120 },
          seconds: { type: "number", minimum: 0 },
          endSeconds: { type: "number", minimum: 0 }
        }
      } }
    }
  }
};

const projectEditTool = {
  name: "editar_projeto_premiere",
  description: "Cria uma pasta, importa arquivos locais indicados pelo usuário, monta uma sequência com clipes de uma pasta da raiz em ordem de nome, renomeia clipes de uma faixa de vídeo em ordem cronológica ou altera o mudo de uma faixa de áudio. Respeita backup, aprovação e somente leitura.",
  inputSchema: {
    type: "object", required: ["operation"], additionalProperties: false,
    properties: {
      operation: { type: "string", enum: ["createBin", "importMedia", "setTrackMute", "renameVideoClips", "createSequenceFromBin"] },
      binName: { type: "string", description: "Nome da pasta do projeto. Obrigatório para createBin e createSequenceFromBin; opcional na importação." },
      sequenceName: { type: "string", description: "Nome da nova sequência para createSequenceFromBin." },
      files: { type: "array", maxItems: 16, items: { type: "string" }, description: "Caminhos absolutos no Windows informados pelo usuário." },
      track: { type: "integer", minimum: 1, description: "Número da faixa: V2 ou A2 equivale a 2 conforme a operação." },
      prefix: { type: "string", description: "Prefixo na renomeação, por exemplo Cena." },
      muted: { type: "boolean" }
    }
  }
};

module.exports = { silenceTool, silenceStatusTool, projectTool, markerBatchTool, projectEditTool };
