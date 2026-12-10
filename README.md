# EditAI

O código original do EditAI é disponibilizado sob a [Licença EditAI de Redistribuição Gratuita](LICENSE). Você pode usar e modificar o plugin, inclusive para editar trabalhos pagos, e redistribuir cópias e versões modificadas gratuitamente. Cobrar para distribuir o plugin ou exigir pagamento para usar uma cópia redistribuída é proibido. O projeto tem código disponível sob uma licença própria com restrição de redistribuição paga.

EditAI é um projeto em desenvolvimento para controlar o Premiere Pro pelo chat. O alvo principal é o painel CEP no Windows. O código inclui conexão MCP, consultas ao projeto, marcadores simples e de intervalo, e análise de pausas com um preset de áudio local. O painel UXP experimental também está no repositório. A paridade com o Edit Link e o suporte ao After Effects permanecem em desenvolvimento. Consulte o [checklist de validação](VALIDATION.md) para saber o que foi testado no Premiere.

## Instalador Windows para o painel CEP

### Usar com o Claude Desktop

O chat fica no Claude Desktop. Feche o Premiere, instale o EditAI 0.2.4 e abra **Window → Extensions → EditAI**. **Conectar ao Claude** abre o aplicativo com o pacote MCPB quando encontra o executável tradicional. Se a confirmação não aparecer, abra **Configurações → Aplicativo para desktop**. No fim da página, em **Extensões**, clique em **Gerenciar**. Abra **Configurações avançadas**, role até o fim, clique em **Instalar extensão** e selecione o pacote exibido no painel. O painel confirma a detecção do cliente após receber uma consulta de ferramentas ou um pedido autenticado.

### Preset local para análise de áudio

O EditAI usa um preset WAV do próprio usuário para renderizar áudio. No Premiere Pro ou Adobe Media Encoder, salve e exporte um preset WAV com **somente áudio**, de preferência PCM de 48 kHz e 16 bits. No painel do EditAI, abra **Opções avançadas → Selecionar preset de áudio** e escolha o `.epr` uma vez. O caminho fica salvo localmente; o preset não integra o instalador. Marcadores e as consultas de projeto funcionam sem esse preset.

Deixe o painel aberto com a conexão ativa. No Claude, peça “Proponha um marcador chamado Revisão aos 5 segundos no Premiere”. O painel mostra a proposta e só cria o marcador após você clicar em **Aplicar marcador**. O botão **Pausar conexão** encerra a comunicação local.

### Usar com o Codex no Windows

Instale o EditAI 0.2.8. No Premiere, abra o painel e clique em **Conectar ao Codex**. O painel registra o endpoint MCP HTTP local em `%USERPROFILE%\.codex\config.toml` ou no diretório indicado por `CODEX_HOME`, se disponível para o Premiere. A entrada antiga criada pelo EditAI é migrada ao clicar no botão. As demais entradas são preservadas, e a primeira alteração de um arquivo existente gera uma cópia `.editai-backup`.

Abra ou reinicie o Codex, mantenha o painel ativo e peça “Use o EditAI para propor um marcador chamado Revisão aos 5 segundos no Premiere”. Confira a detecção do cliente MCP HTTP e aprove o marcador no painel.

### Logs locais

### Usar com Ollama via Cherry Studio

No EditAI 0.2.14, clique em **Copiar configuração MCP** na linha do Cherry Studio. No Cherry Studio, vá a **Configurações → Servidores MCP → Importar JSON**, cole a configuração e habilite **EditAI** no chat. Selecione um modelo Ollama local com suporte a ferramentas. O painel exibe **Cherry Studio conectado** depois de uma consulta autenticada. Peça um marcador chamado Revisão aos 5 segundos e confira a timeline. A instalação do Ollama, do Cherry Studio e do modelo é independente do instalador do EditAI.

O painel mostra o endereço da ponte local quando está ativa. O Codex usa MCP HTTP em `127.0.0.1:37845/mcp`. O pacote Claude existente usa o runtime do próprio Claude e continua falando com a ponte local. O instalador 0.2.8 não distribui o executável Node.js separado.

Desde a versão 0.2.5, **Abrir logs** abre `%LOCALAPPDATA%\EditAI\logs`. O arquivo `premiere.jsonl` registra a conexão, a proposta, a aprovação e o resultado da aplicação. Para gerar também `claude-mcp.jsonl`, atualize a extensão instalada no Claude com o MCPB que acompanha a versão 0.2.5. Os arquivos registram horários, etapas e códigos de erro, sem incluir prompts, nomes de marcadores, credenciais ou caminhos de projetos. Cada componente mantém um log atual e um anterior, com rotação a partir de 256 KiB.

O alvo CEP usa o mesmo painel de marcadores via ExtendScript. Rode `npm run build:cep` para gerar `dist/cep`. A versão 0.1.1 declara Premiere Pro 25.0 a 99.9, com runtime CEP compatível. O intervalo declarado permite a descoberta em versões posteriores, mas a compatibilidade precisa ser verificada no Premiere.

Para preparar a distribuição, assine `dist/cep` como ZXP com o Adobe ZXPSignCmd e extraia o conteúdo assinado em `dist/cep-signed`, preservando `META-INF`. Compile `installer/EditAI.iss` no Inno Setup para gerar `dist/EditAI-Setup.exe`. O compilador exige a presença do arquivo de assinatura. O instalador solicita permissão administrativa e copia a extensão para `C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\com.editai.premiere` num Windows de 64 bits com caminho padrão.

Após a instalação, reinicie o Premiere e procure **EditAI** em **Janela → Extensões**. Teste em uma conta com a configuração padrão do CEP. A edição CEP cria os marcadores em sequência, e uma falha pode deixar marcadores já criados. A assinatura do ZXP, a compilação do EXE e o carregamento real no Premiere ainda estão pendentes.

### Gerar o instalador de teste no Windows

Com Node.js 22+, Adobe ZXPSignCmd e Inno Setup instalados, rode na raiz do projeto no PowerShell, ajustando os caminhos:

```powershell
.\scripts\build-windows-test.ps1 -ZXPSignCmd 'C:\Ferramentas\ZXPSignCmd.exe' -InnoCompiler 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe'
```

O script roda os testes, assina e verifica o ZXP com um certificado CEP autoassinado temporário e compila `dist\EditAI-Setup.exe`. O instalador de teste não tem assinatura Authenticode. Use esse build somente para validação interna.

1. Feche o Premiere e rode o instalador em um Windows com configuração padrão do CEP. Confirme que a pasta `com.editai.premiere` foi criada dentro de `Common Files\Adobe\CEP\extensions`.
2. Abra o Premiere e confira se **EditAI** aparece em **Janela → Extensões**.
3. Com Ollama rodando e um modelo baixado, abra uma sequência com mais de cinco segundos e peça um marcador chamado “Revisão” aos 5 segundos. Confirme a prévia, aplique e confira o nome e o tempo na timeline.
4. Feche o Premiere, desinstale o EditAI pelos aplicativos instalados do Windows e reabra o Premiere para confirmar que o painel saiu do menu.

## Abrir no Premiere com UXP

1. No Windows ou macOS, instale o Premiere Pro e o UXP Developer Tool pelo Creative Cloud.
2. Rode `npm run build:premiere` com Node.js 22 ou superior, ou extraia o ZIP de desenvolvimento.
3. Ative o modo de desenvolvimento de plugins no Premiere, se solicitado, e reinicie o aplicativo.
4. No UXP Developer Tool, adicione o `manifest.json` de `dist/premiere` (ou da pasta extraída) e clique em **Load** com o Premiere aberto.
5. Abra o EditAI pelo menu **Janela → Plugins do UXP**. Abra uma sequência com mais de cinco segundos, escolha o provedor e informe o nome de um modelo disponível. Para Ollama, inicie o serviço local na porta 11434 e tenha o modelo baixado. Para OpenAI ou Anthropic, informe a chave da API no painel.
6. Use o pedido “Crie um marcador chamado Revisão aos 5 segundos”. Clique em **Gerar prévia**, confira posições e nomes, e clique em **Aplicar marcadores**. Verifique o marcador e teste desfazer no Premiere.

Para distribuição, use **Package** no UXP Developer Tool com o manifesto carregado. O resultado esperado é um instalador Adobe `.ccx`, que o usuário abre com o Creative Cloud. O ZIP de desenvolvimento é para carga pelo UXP Developer Tool. A geração do CCX e a instalação ainda precisam ser verificadas numa máquina com as ferramentas Adobe.

## Escopo do painel

Conexões no Premiere validadas pelo usuário no Windows:

- [x] Claude Desktop via MCP. Marcador na timeline.
- [x] Codex via MCP. Marcador na timeline.
- [x] ChatGPT no modo Work. Marcador confirmado pelo usuário.
- [ ] ChatGPT no modo Chat. O fluxo local de referência grava a configuração do Codex e não demonstrou suporte a esse modo.
- [x] IA local via Ollama e Cherry Studio. Consulta MCP e marcador aplicados, confirmados pelo usuário e pelo log do Premiere.

| Módulo | Critério funcional |
| --- | --- |
| Silêncios | Detectar pausas localmente, oferecer três ritmos, mostrar prévia e fechar lacunas em todas as faixas mantendo a sincronia. Permitir desfazer e gerar uma sequência nova em lote. |
| J-cuts e L-cuts | Alternar cortes de áudio adiantados ou atrasados com duração em quadros, respeitar a mídia disponível e criar backup da sequência. |
| Marcadores de batida | Estimar BPM e fase da batida, oferecer sete densidades e gravar marcadores no clipe ou na sequência. |
| Efeitos sonoros | Associar cores de marcadores a sons reutilizáveis, com trecho, volume e faixa configuráveis e faixas extras para sobreposições. |
| Biblioteca de LUTs | Organizar arquivos .cube em coleções, comparar miniaturas no quadro atual e aplicar o look preservando a correção existente. |
| Áreas seguras | Sobrepor guias de Reels, TikTok e Shorts ao longo de uma sequência vertical e oferecer um controle para ocultá-las antes da exportação. |
| Controle de tempo | Registrar atividade por projeto, vídeo e etapa, pausar por inatividade, atribuir nests e multicam ao vídeo correspondente e calcular valor/hora com ajustes manuais. |
| Assistente | Interpretar pedidos em português, acionar as ferramentas do painel, usar transcrição local e quadros quando solicitados, criar títulos e animações e oferecer confirmação de exclusões, ponto de restauração e pausa. |

Peça no chat para analisar ou marcar os silêncios da sequência ativa ou de uma faixa como A2. O Premiere renderiza `%TEMP%\editai-audio-…\sequence.wav`, que o EditAI analisa em blocos e tenta apagar ao terminar, mesmo em caso de falha. A ferramenta **consultar_analise_silencios_premiere** recupera o andamento ou o resultado sem iniciar outro render. Pedidos idênticos reutilizam o último resultado da sessão, a menos que se peça explicitamente nova análise. Com marcação explícita, o EditAI propõe ou aplica marcadores, respeitando aprovação e backup. A remoção sincronizada dos trechos continua pendente.

O pacote CEP organiza a interface em `client/`, o código ExtendScript em `host/` e o conector Claude em `connect/`. Uma atualização remove os antigos arquivos soltos do EditAI na raiz da extensão e mantém o manifesto e a assinatura em `CSXS/` e `META-INF/`.

O painel mostra os passos realizados pelo EditAI. **Somente leitura** bloqueia edições e mantém a análise. **Salvar backup antes de cada edição** salva o projeto atual e copia o `.prproj` para `%LOCALAPPDATA%\EditAI\backups`; **Abrir backups** abre essa pasta. Se o backup falhar, a alteração é interrompida. Essa cópia guarda o projeto, sem duplicar a mídia associada. **Executar ações suportadas sem aprovação no painel** aplica os pedidos de marcador diretamente e continua respeitando o modo de leitura e o backup.

Os critérios de timeline usam o Premiere como referência. No After Effects, as operações disponíveis devem ser mapeadas para composições e camadas conforme o suporte do host.

## Escolha de IA

- **Ollama** roda no computador, sem cobrança por chamada.
- **OpenAI** e **Anthropic** usam chaves de API e podem cobrar por uso. As assinaturas do ChatGPT e do Claude são serviços separados. A conexão direta com esses aplicativos ainda não foi implementada.

## O que já roda

O planejador aceita os três provedores. Para a prévia de marcadores, o painel envia ao provedor o pedido e a duração da sequência. A chave fica no painel durante a sessão. O detector de silêncios recebe áudio PCM normalizado por canal e retorna intervalos em segundos para prévia. A leitura do áudio e a aplicação dos intervalos na timeline ainda estão pendentes.

Com Node.js 22 ou superior, rode `npm test`.
