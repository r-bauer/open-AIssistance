use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CopilotRequest {
    model: String,
    question: String,
    context: String,
}

#[derive(Serialize)]
struct OllamaMessage {
    role: &'static str,
    content: String,
}

#[derive(Serialize)]
struct OllamaRequest {
    model: String,
    stream: bool,
    messages: Vec<OllamaMessage>,
}

#[derive(Deserialize)]
struct OllamaResponse {
    message: OllamaResponseMessage,
}

#[derive(Deserialize)]
struct OllamaResponseMessage {
    content: String,
}

#[tauri::command]
async fn ask_ollama(request: CopilotRequest) -> Result<String, String> {
    let system = "Você é um coach de entrevistas. Responda em português brasileiro, de forma curta, natural e verdadeira. Use apenas fatos presentes no contexto. Quando adequado, estruture pela técnica STAR. Nunca invente experiência.";
    let prompt = format!(
        "CONTEXTO DO CANDIDATO:\n{}\n\nPERGUNTA:\n{}",
        request.context, request.question
    );
    let body = OllamaRequest {
        model: request.model,
        stream: false,
        messages: vec![
            OllamaMessage {
                role: "system",
                content: system.into(),
            },
            OllamaMessage {
                role: "user",
                content: prompt,
            },
        ],
    };

    let response = reqwest::Client::new()
        .post("http://127.0.0.1:11434/api/chat")
        .json(&body)
        .send()
        .await
        .map_err(|error| format!("Não foi possível conectar ao Ollama: {error}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "O Ollama respondeu com o status {}",
            response.status()
        ));
    }

    response
        .json::<OllamaResponse>()
        .await
        .map(|payload| payload.message.content)
        .map_err(|error| format!("Resposta inválida do Ollama: {error}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![ask_ollama])
        .run(tauri::generate_context!())
        .expect("error while running Tauri application");
}
