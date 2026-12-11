# EditAI

Controle o Adobe Premiere Pro pelo chat com Claude Desktop, Codex, ChatGPT Work ou Ollama via Cherry Studio. O EditAI é uma extensão CEP para Windows. O painel mostra a conexão, a porta MCP local e as ações executadas no projeto.

## Instalação

1. Feche o Premiere Pro e baixe o `EditAI-Setup-*.exe` do pré-release mais recente.
2. Execute o instalador e abra o Premiere Pro.
3. Vá em **Janela → Extensões → EditAI**. Mantenha o painel aberto enquanto usa a IA.

O instalador inclui a extensão CEP e o conector do Claude Desktop. O uso do painel dispensa uma instalação separada de Node.js.

[Baixar o pré-release](https://github.com/vinilimati/EditAI/releases)

## Conectar a IA

- **Claude Desktop** — clique em **Conectar ao Claude**. Se o pacote não abrir para instalação, vá em **Configurações → Aplicativo para desktop → Extensões → Gerenciar → Configurações avançadas → Instalar extensão** e selecione o `.mcpb` indicado no painel.
- **Codex e ChatGPT Work** — clique em **Conectar ao Codex** e reabra o cliente após configurar a conexão. Se você iniciar o pedido no Chat do ChatGPT, encaminhe-o ao Work para executar a ferramenta local.
- **Ollama via Cherry Studio** — clique em **Copiar configuração MCP**, importe o JSON em **Configurações → Servidores MCP** e habilite o EditAI no chat com um modelo compatível com ferramentas.

Para testar, peça “Crie um marcador chamado Revisão aos 5 segundos na sequência ativa”. Aguarde a indicação de cliente conectado e aprove a proposta no painel quando solicitado.

## Recursos e validação

O painel oferece consultas ao projeto, marcadores pontuais e de intervalo, análise de pausas, edição básica do projeto, modo somente leitura e backup antes de edições. A análise de pausas requer selecionar uma vez um preset WAV de áudio `.epr` exportado do Premiere ou do Adobe Media Encoder. As mídias da sequência podem estar em outros formatos compatíveis com o Premiere.

Consulte o [checklist de validação](VALIDATION.md) e o [estado da implementação](IMPLEMENTATION-STATUS.md) para acompanhar os testes e os recursos em desenvolvimento. **Abrir logs** no painel abre a pasta de diagnóstico. Em caso de falha, indique a versão do Premiere, a versão do EditAI e os passos para reproduzir o problema. [Enviar feedback](https://github.com/vinilimati/EditAI/issues/new)

## Desenvolvimento

Com Node.js 22 ou superior, use `npm test` para verificar o código e `npm run build:cep` para gerar o painel em `dist/cep`.

## Licença

A licença permite usar e modificar o EditAI, inclusive para trabalhos pagos, e redistribuir gratuitamente o plugin e suas versões modificadas. A redistribuição paga é proibida. [Licença EditAI de Redistribuição Gratuita](LICENSE)
