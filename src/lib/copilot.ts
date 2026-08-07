import { invoke } from "@tauri-apps/api/core";

export type Provider = "groq" | "ollama";

export type CopilotRequest = {
  provider: Provider;
  model: string;
  question: string;
  context: string;
};

export async function askCopilot(request: CopilotRequest): Promise<string> {
  return invoke<string>("ask_copilot", { request });
}
