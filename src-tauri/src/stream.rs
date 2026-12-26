use super::*;
use tauri::ipc::Channel;

#[derive(Default)]
struct Stream {
    pending: Vec<u8>,
    answer: String,
    done: bool,
}

impl Stream {
    fn push(
        &mut self,
        bytes: &[u8],
        groq: bool,
        mut emit: impl FnMut(String) -> Result<(), String>,
    ) -> Result<(), String> {
        self.pending.extend_from_slice(bytes);
        while let Some(end) = self.pending.iter().position(|&b| b == b'\n') {
            let line: Vec<_> = self.pending.drain(..=end).collect();
            let line = std::str::from_utf8(&line)
                .map_err(|_| "Texto inválido.")?
                .trim();
            if line.is_empty() || self.done {
                continue;
            }
            let data = if groq {
                let Some(data) = line.strip_prefix("data:") else {
                    continue;
                };
                if data.trim() == "[DONE]" {
                    self.done = true;
                    break;
                }
                data
            } else {
                line
            };
            let json: serde_json::Value =
                serde_json::from_str(data).map_err(|_| "Resposta inválida durante a geração.")?;
            if json.get("error").is_some() {
                return Err("O provedor interrompeu a resposta.".into());
            }
            let content = if groq {
                &json["choices"][0]["delta"]["content"]
            } else {
                &json["message"]["content"]
            };
            if let Some(text) = content.as_str().filter(|s| !s.is_empty()) {
                self.answer.push_str(text);
                emit(text.to_owned())?;
            }
            if !groq && json["done"] == true {
                self.done = true;
            }
        }
        Ok(())
    }
}

#[tauri::command]
pub async fn ask_copilot(
    request: CopilotRequest,
    key: tauri::State<'_, ApiKey>,
    on_text: Channel<String>,
) -> Result<String, String> {
    if request.question.trim().is_empty() || request.model.trim().is_empty() {
        return Err("Preencha o modelo e a pergunta.".into());
    }
    let client = http_client()?;
    let post = match request.provider.as_str() {
        "groq" => client.post(GROQ_CHAT_URL).bearer_auth(key.get()?),
        "ollama" => client.post(OLLAMA_CHAT_URL),
        _ => return Err("Provedor desconhecido.".into()),
    };
    let mut response = post
        .json(&build_request(&request))
        .send()
        .await
        .map_err(|_| "Falha ao conectar ao provedor.")?;
    if !response.status().is_success() {
        return Err(status_error(response.status()));
    }
    let mut state = Stream::default();
    let groq = request.provider == "groq";
    let emit = |text| {
        on_text
            .send(text)
            .map_err(|_| "Janela fechada.".to_string())
    };
    while let Some(bytes) = response
        .chunk()
        .await
        .map_err(|_| "Conexão interrompida.")?
    {
        state.push(&bytes, groq, emit)?;
        if state.done {
            break;
        }
    }
    state.push(b"\n", groq, emit)?;
    if !state.done || state.answer.trim().is_empty() {
        return Err("Resposta incompleta. Tente novamente.".into());
    }
    Ok(state.answer)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn split_utf8_and_multiple_events() {
        let mut s = Stream::default();
        let mut out = String::new();
        let data = "data: {\"choices\":[{\"delta\":{\"content\":\"Olá\"}}]}\r\n\ndata: [DONE]\n";
        for byte in data.as_bytes() {
            s.push(&[*byte], true, |t| {
                out.push_str(&t);
                Ok(())
            })
            .unwrap();
        }
        assert!(s.done);
        assert_eq!(out, "Olá");
    }

    #[test]
    fn local_stream() {
        let mut s = Stream::default();
        s.push(
            b"{\"message\":{\"content\":\"Oi\"}}\n{\"done\":true}\n",
            false,
            |_| Ok(()),
        )
        .unwrap();
        assert!(s.done);
        assert_eq!(s.answer, "Oi");
    }
}
