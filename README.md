# open-AIssistance

Assistente open source para praticar entrevistas usando Groq Cloud ou um modelo local no Ollama. O projeto é voltado a simulações e situações nas quais o uso de assistência tenha sido autorizado.

## Funcionalidades atuais

- Alternância entre Groq Cloud e Ollama local
- Contexto personalizado com currículo e descrição da vaga
- Sugestões de resposta orientadas pela técnica STAR
- Chave Groq lida somente pelo backend Rust/Tauri
- Aplicativo desktop multiplataforma com Tauri 2
- Interface responsiva em React e TypeScript

## Pré-requisitos

- Node.js LTS
- Rust com toolchain MSVC
- Microsoft C++ Build Tools com `Desktop development with C++`
- Uma chave Groq para o modo nuvem
- Ollama com `qwen3:4b` apenas para o modo local

## Executar com Groq

Defina a chave somente na sessão atual do PowerShell e inicie o aplicativo na mesma janela:

```powershell
$env:GROQ_API_KEY = Read-Host "Cole sua chave Groq"
npm.cmd install
npm.cmd run tauri dev
```

Na interface, selecione `Groq Cloud` e mantenha o modelo `openai/gpt-oss-20b`.

## Executar com Ollama

```powershell
ollama pull qwen3:4b
npm.cmd run tauri dev
```

O serviço do Ollama deve estar disponível em `http://127.0.0.1:11434`.

## Compilar

```powershell
npm.cmd run build
npm.cmd run tauri build
```

## Segurança da chave

- Nunca coloque a chave em `package.json`, no código-fonte ou em arquivos enviados ao GitHub.
- A variável temporária desaparece quando o PowerShell é fechado.
- Aplicativos distribuídos devem permitir que cada usuário forneça sua própria chave ou usar um backend autenticado; uma chave embutida em um executável pode ser extraída.

## Estrutura

```text
src/                  Interface React
  lib/copilot.ts      Ponte entre a interface e o Tauri
src-tauri/            Aplicativo nativo e integrações
  src/lib.rs          Provedores Groq e Ollama
  capabilities/       Permissões do aplicativo
```

## Próximas etapas

- Streaming de respostas
- Captura de microfone autorizada
- Transcrição com Whisper
- Upload e extração local de currículo
- Simulador e relatório pós-entrevista
- Testes automatizados e releases pelo GitHub Actions

## Uso responsável

Respeite as políticas do entrevistador, empregador e plataforma. Não use o projeto para ocultar assistência ou deturpar habilidades e experiências.

## Licença

[MIT](LICENSE)
