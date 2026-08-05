import { invoke } from "@tauri-apps/api/core";

export type CopilotRequest = {
  model: string;
  question: string;
  context: string;
};

export async function askCopilot(request: CopilotRequest): Promise<string> {
  return invoke<string>("ask_ollama", { request });
}

