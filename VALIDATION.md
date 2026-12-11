# Rodada única de validação do Edit Link

Instalar o pacote e o conector uma vez, quando o lote estiver pronto. Usar uma cópia do projeto com duas sequências, uma mídia desconectada, clipes sobrepostos em faixas distintas e trechos vazios conhecidos.

| Fluxo | Resultado a conferir | Estado |
| --- | --- | --- |
| Conectar Claude, Codex e Ollama | Cliente detectado, pedido recebido e marcador na timeline | Validado pelo usuário em versões anteriores |
| ChatGPT Work | Pedido encaminhado da conversa para Work e executado | Validado pelo usuário em versão anterior |
| Consultar projeto, sequências e mídia offline | Contagens e nomes conferem com o projeto, sem caminhos de mídia na resposta | Implementado neste lote |
| Consultar lacunas | Só listar trechos sem clipes de áudio ou vídeo em nenhuma faixa | Implementado neste lote |
| Listar marcadores e criar um lote de intervalos | Ler comentários e início/fim; aplicar lote com um backup e uma aprovação quando habilitados | Implementado neste lote |
| Analisar áudio e marcar pausas | Conferir intervalo renderizado, faixa escolhida e tempos na timeline | Implementação parcial, validar no Premiere |
| Organização e montagem | Criar uma pasta, importar arquivos locais nela e renomear clipes de uma faixa de vídeo em ordem | Implementado neste lote; posicionar mídia ainda pendente |
| Edição de timeline | Cortar, remover intervalos, ajustar velocidade e congelar quadros | Pendente |
| Visual e efeitos | LUT, transições, escala e cópia de efeitos | Pendente |
| Áudio e legendas | Silenciar e reativar uma faixa sem mudar as outras | Mudo implementado neste lote; volume, transcrição e legendas pendentes |
| Quadros, animações e exportação | Capturar quadros, inserir títulos e exportar | Pendente |

## Publicação no GitHub

- Destino configurado: `vinilimati/EditAI`.
- Executar testes e build a partir de um checkout limpo. O workflow verifica código e build, sem publicar artefatos.
- Licença definida para o código original: [Licença EditAI de Redistribuição Gratuita](LICENSE). O preset do Adobe foi removido do pacote distribuído e deve ser configurado localmente pelo usuário.
- Conferir que anexos, logs, certificados, chaves e instaladores de terceiros estão fora dos arquivos publicados.
- Após a validação do lote, gerar e testar o instalador de distribuição e publicar a versão no GitHub.

### Montagem a partir de uma pasta do projeto

- [ ] No chat, peça “Monte uma sequência chamada Primeiro corte com os clipes da pasta Brutos em ordem de nome”. Use uma pasta na raiz que contenha clipes online e aprove quando solicitado.
- [ ] Confira o nome da sequência e a ordem dos clipes. Repita com o mesmo nome e confirme que não foi criada uma segunda sequência.
