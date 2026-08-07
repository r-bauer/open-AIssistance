use serde::{Deserialize, Serialize};
use std::{env, time::Duration};

const OLLAMA_CHAT_URL: &str = "http://127.0.0.1:11434/api/chat";
const GROQ_CHAT_URL: &str = "https://api.groq.com/openai/v1/chat/completions";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CopilotRequest {
    provider: String,
    model: String,
    question: String,
    context: String,
}

#[derive(Serialize)]
struct ChatMessage {
    role: &'static str,
    content: String,
}

#[derive(Serialize)]
struct ChatRequest {
    model: String,
    stream: bool,
    messages: Vec<ChatMessage>,
}

#[derive(Deserialize)]
struct OllamaResponse {
    message: ResponseMessage,
}

#[derive(Deserialize)]
struct GroqResponse {
    choices: Vec<GroqChoice>,
}

#[derive(Deserialize)]
struct GroqChoice {
    message: ResponseMessage,
}

#[derive(Deserialize)]
struct ResponseMessage {
    content: String,
}

fn build_request(request: &CopilotRequest) -> ChatRequest {
    let system = "Voce e um coach de entrevistas. Responda em portugues brasileiro, de forma curta, natural e verdadeira. Use apenas fatos presentes no contexto. Quando adequado, estruture pela tecnica STAR. Nunca invente experiencia.";
    let prompt = format!(
        "CONTEXTO DO CANDIDATO:\n{}\n\nPERGUNTA:\n{}",
        request.context.trim(),
        request.question.trim()
    );

    ChatRequest {
        model: request.model.clone(),
        stream: false,
        messages: vec![
            ChatMessage {
                role: "system",
                content: system.into(),
            },
            ChatMessage {
                role: "user",
                content: prompt,
            },
        ],
    }
}

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|error| format!("Nao foi possivel preparar a conexao: {error}"))
}

async fn ask_ollama(request: &CopilotRequest) -> Result<String, String> {
    let response = http_client()?
        .post(OLLAMA_CHAT_URL)
        .json(&build_request(request))
        .send()
        .await
        .map_err(|error| format!("Nao foi possivel conectar ao Ollama: {error}"))?;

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
        .map_err(|error| format!("Resposta invalida do Ollama: {error}"))
}

async fn ask_groq(request: &CopilotRequest) -> Result<String, String> {
    let api_key = env::var("GROQ_API_KEY").map_err(|_| {
        "GROQ_API_KEY nao foi definida. Inicie o aplicativo pelo mesmo PowerShell em que a chave foi configurada."
            .to_string()
    })?;

    if api_key.trim().is_empty() {
        return Err("GROQ_API_KEY esta vazia.".to_string());
    }

    let response = http_client()?
        .post(GROQ_CHAT_URL)
        .bearer_auth(api_key)
        .json(&build_request(request))
        .send()
        .await
        .map_err(|error| format!("Nao foi possivel conectar ao Groq: {error}"))?;

    let status = response.status();
    if !status.is_success() {
        let details = response.text().await.unwrap_or_default();
        return Err(format!("O Groq respondeu com o status {status}: {details}"));
    }

    let payload = response
        .json::<GroqResponse>()
        .await
        .map_err(|error| format!("Resposta invalida do Groq: {error}"))?;

    payload
        .choices
        .into_iter()
        .next()
        .map(|choice| choice.message.content)
        .ok_or_else(|| "O Groq retornou uma resposta vazia.".to_string())
}

#[tauri::command]
async fn ask_copilot(request: CopilotRequest) -> Result<String, String> {
    if request.question.trim().is_empty() {
        return Err("Digite uma pergunta antes de continuar.".to_string());
    }

    match request.provider.as_str() {
        "groq" => ask_groq(&request).await,
        "ollama" => ask_ollama(&request).await,
        _ => Err("Provedor de IA desconhecido.".to_string()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![ask_copilot])
        .run(tauri::generate_context!())
        .expect("error while running Tauri application");
}
