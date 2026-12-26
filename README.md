# open-AIssistance

Assistente de código aberto para reuniões. O aplicativo acompanha a conversa, transcreve as falas e sugere respostas, perguntas de esclarecimento e próximos passos com base na pauta e no que acabou de ser discutido.

As sugestões aparecem na sua tela. Você decide o que compartilhar com os participantes.

## Como usar

1. Na aba **Reunião**, preencha **Pauta e objetivo**. Inclua as decisões que precisam ser tomadas e as restrições já conhecidas.
2. Escolha **Sistema e microfone** para acompanhar os dois lados de uma chamada. Use fones para evitar eco. Também é possível selecionar só o microfone ou só o áudio do sistema.
3. Escolha o idioma das sugestões. O padrão é inglês. Selecione **Português** ou **Automático** para acompanhar o idioma da fala mais recente. A transcrição aceita inglês e português.
4. Confirme que tem autorização para captar a conversa e enviar os dados ao Groq. Clique em **Iniciar reunião**. Cada captura dura até 90 minutos.
5. Use **Compactar** para manter a sugestão e os controles à vista. Clique em **Pausar** para interromper a captura e em **Retomar** para continuar com o contexto recente.
6. Para finalizar, pause a captura e clique em **Encerrar e limpar**.

### Exemplo de pauta

> Precisamos decidir se a instalação pode começar na sexta-feira. Ainda falta confirmar a entrega dos equipamentos e a disponibilidade da equipe de testes.

Se alguém mencionar um atraso, o assistente poderá sugerir uma pergunta como “Quais etapas da instalação podemos adiantar enquanto aguardamos os equipamentos?”.

## Privacidade e limites

- A captura começa desligada. O modo Reunião usa o Groq Cloud para transcrever o áudio selecionado e gerar sugestões com a pauta e trechos recentes da conversa.
- A saída do sistema pode incluir notificações e sons de outros aplicativos. Silenciar o microfone no aplicativo de chamadas não interrompe a captura pelo open-AIssistance.
- O painel mantém em memória até 20 trechos e 10 sugestões. Encerrar e limpar, trocar de modo ou fechar a janela remove esses dados do painel. O aplicativo não grava arquivos de áudio nem salva as reuniões no histórico local.
- Solicitações já enviadas ao provedor podem terminar após a pausa. Verifique as regras da sua organização antes de usar o serviço com informações confidenciais.
- As etiquetas **Sistema** e **Microfone** indicam a origem do áudio. Falas simultâneas podem aparecer fora de ordem. Confira nomes, números, prazos e compromissos antes de usar uma sugestão.

## Instalação no Ubuntu 26.04

O modo Reunião usa PipeWire e WirePlumber. Os comandos abaixo pressupõem uma sessão gráfica com áudio configurado e uma [chave de API do Groq](https://console.groq.com/keys).

```bash
sudo apt update
sudo apt install git build-essential nodejs npm rustc cargo pkg-config libwebkit2gtk-4.1-dev python3 zenity libsecret-tools pipewire-bin wireplumber poppler-utils
git clone https://github.com/r-bauer/open-AIssistance.git
cd open-AIssistance
npm ci
npm run build
cargo build --manifest-path src-tauri/Cargo.toml --locked --features tauri/custom-protocol
python3 scripts/groq.py
```

Nas próximas execuções, rode apenas `python3 scripts/groq.py` na pasta do projeto.

### Chave do Groq

O iniciador consulta a variável `GROQ_API_KEY` e depois o chaveiro do Ubuntu. Se precisar da chave, ele abre um campo oculto. Escolha **Guardar** para usar o chaveiro ou **Só nesta sessão** para evitar o armazenamento. A chave chega ao processo Rust pela entrada padrão e fica fora da interface React.

Para excluir a chave do chaveiro, feche o aplicativo e execute `python3 scripts/groq.py --forget`. Para revogar a chave no provedor, use o console do Groq. Nunca inclua credenciais em arquivos versionados.

### Solução de problemas

| Sintoma | O que verificar |
| --- | --- |
| O botão de início está desativado | Confira a autorização para a captura e o envio ao Groq. |
| A fala aparece duas vezes | Use fones ou selecione apenas uma fonte de áudio. |
| O som parou após trocar de dispositivo | Confira as entradas e saídas padrão do Ubuntu, pause e retome a captura. |
| Há transcrição, mas nenhuma sugestão | O assistente pode aguardar mais contexto quando há apenas saudações, repetições ou frases incompletas. |

## Desenvolvimento

A interface usa React, TypeScript e Vite. O backend usa Rust e Tauri 2. A captura de reuniões é específica do Linux. Para trabalhar na interface com recarga automática, execute `npm run tauri dev`. Para testar a integração com Groq nesse modo, defina `GROQ_API_KEY` na sessão do terminal.

```bash
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib --features tauri/custom-protocol
```

| Arquivo | Responsabilidade |
| --- | --- |
| `src/Meeting.tsx` | Pauta, controles, conversa recente e sugestões |
| `src/lib/copilot.ts` | Comunicação entre React e Tauri |
| `src-tauri/src/audio.rs` | Captura por fonte e transcrição com Whisper |
| `src-tauri/src/pauses.rs` | Separação dos trechos de fala |
| `src-tauri/src/meeting.rs` | Instruções e contexto das sugestões |
| `src-tauri/src/stream.rs` | Exibição progressiva das respostas |
| `scripts/groq.py` | Inicialização e integração com o chaveiro do Ubuntu |

## Licença

[MIT](LICENSE)
