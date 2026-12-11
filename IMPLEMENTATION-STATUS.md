# Integração dos módulos no EditAI

A prioridade atual é o Edit Link: leitura do projeto, marcadores simples e de intervalo, organização e edição básica da timeline, áudio, inspeção de quadros e exportação. Os módulos especializados ficam em seguida. A versão 0.2.21 inclui consulta da sequência, marcadores de intervalo, criação de pastas, importação de arquivos, montagem de sequência a partir de uma pasta do projeto, renomeação de clipes e controle de mudo. Cortes de timeline, exportação, inspeção de quadros, efeitos, transcrição e animações ainda estão pendentes.

O ZIP de referência contém oito extensões CEP independentes. Os módulos de edição que incluem `client/js/ai-port.js` expõem ações próprias a partir do painel. O EditAI mantém uma ponte MCP única e implementa as operações no próprio host do Premiere, sem depender da instalação desses painéis.

| Módulo | Implementação encontrada no ZIP | Estado no EditAI |
| --- | --- | --- |
| Edit Link | Painel CEP, conector MCPB, ferramentas do host e configuração do cliente | Claude, Codex e Ollama via Cherry Studio testados pelo usuário; ChatGPT Work usa a rota local. |
| Auto Silence | Exportação de referência, leitor RIFF/RF64, análise de áudio e sequência de cortes com fluxo de importação próprio | Render limitado e leitura de pausas com marcação opcional. Cortes sincronizados pendentes. |
| Auto J-Cut | Preparação de sequência, sobreposição de áudio e geração de J-cuts | Pendente. |
| Beat Marker | Exportação de faixa, análise de batida e criação/remoção de marcadores | O exportador PCM é compartilhável. BPM, grade de batidas e densidades estão pendentes. |
| Auto Sound FX | Contexto da timeline, associação de sons e inserção em faixas de áudio | Pendente. |
| LUT Library | Exportação de quadro, prévia e aplicação de look via Lumetri | Pendente. |
| Margens | Imagens de guia na timeline e controle de visibilidade | Pendente. |
| Time Tracker | Leitura de seleção, projeto e sequência, com painel de acompanhamento próprio | Pendente. |

O teste de cada módulo deve usar um projeto real no Premiere e verificar o resultado na timeline ou no relatório correspondente. O ZIP serve de referência para contratos e comportamento. A existência de uma implementação no ZIP não conta como validação no EditAI.
