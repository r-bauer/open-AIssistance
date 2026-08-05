# open-AIssistance

Assistente open source e local-first para praticar entrevistas com um modelo executado pelo Ollama. O projeto é voltado a simulações e situações nas quais o uso de assistência tenha sido autorizado.

## Funcionalidades atuais

- Contexto personalizado com currículo e descrição da vaga
- Geração local de sugestões de resposta
- Integração com qualquer modelo disponível no Ollama
- Aplicativo desktop multiplataforma com Tauri 2
- Interface responsiva em React e TypeScript

## Pré-requisitos

- Node.js LTS
- Rust com toolchain MSVC
- Microsoft C++ Build Tools com `Desktop development with C++`
- Ollama com o modelo `qwen3:4b`

## Executar

```powershell
npm install
ollama pull qwen3:4b
npm run tauri dev
```

O serviço do Ollama deve estar disponível em `http://127.0.0.1:11434`.

## Compilar

```powershell
npm run build
npm run tauri build
```

## Estrutura

```text
src/                  Interface React
  lib/ollama.ts       Ponte entre a interface e o Tauri
src-tauri/            Aplicativo nativo e integração local
  src/lib.rs          Comando que consulta o Ollama
  capabilities/       Permissões do aplicativo
```

## Próximas etapas

- Captura de microfone autorizada
- Detecção de atividade de voz com Silero VAD
- Transcrição local com whisper.cpp
- Upload e extração local de currículo
- Simulador e relatório pós-entrevista
- Testes automatizados e releases pelo GitHub Actions

## Uso responsável

Respeite as políticas do entrevistador, empregador e plataforma. Não use o projeto para ocultar assistência ou deturpar habilidades e experiências.

## Licença

[MIT](LICENSE)
