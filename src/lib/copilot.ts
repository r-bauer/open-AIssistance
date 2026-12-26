import { Channel, invoke } from "@tauri-apps/api/core";

export type Provider = "groq" | "ollama";

export type ReplyLanguage = "en" | "pt" | "auto";

export type CopilotRequest = {
  provider: Provider;
  meeting?: boolean;
  replyLanguage: ReplyLanguage;
  model: string;
  question: string;
  context: string;
};

export async function askCopilot(request: CopilotRequest, append: (part: string) => void) {
  const onText = new Channel<string>();
  onText.onmessage = append;
  try {
    return await invoke<string>("ask_copilot", { request, onText });
  } finally {
    // The final response already includes all chunks.
    onText.onmessage = () => {};
  }
}

export type AudioSource = "microphone" | "system";

export async function record(source: AudioSource | "both", automatic: boolean, append: (text: string) => void, meeting = false) {
  const onText = new Channel<string>();
  onText.onmessage = append;
  await invoke<void>("record", { source, automatic, meeting, onText });
}

export function stopRecording() {
  return invoke<void>("stop_recording");
}
