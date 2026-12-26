use std::io::Write;
use std::process::{Command, Stdio};
use tauri::ipc::{InvokeBody, Request};

fn extract(pdf: Vec<u8>) -> Result<String, String> {
    if pdf.len() > 10 * 1024 * 1024 || !pdf.starts_with(b"%PDF-") {
        return Err("Escolha um PDF válido de até 10 MB.".into());
    }
    let mut child = Command::new("/usr/bin/pdftotext")
        .args(["-enc", "UTF-8", "-nopgbrk", "-", "-"])
        .env_remove("GROQ_API_KEY")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Instale poppler-utils no Ubuntu para importar PDFs.")?;
    let mut input = child.stdin.take().unwrap();
    let writer = std::thread::spawn(move || input.write_all(&pdf));
    let result = child
        .wait_with_output()
        .map_err(|_| "Falha ao ler o PDF.")?;
    if !result.status.success() || !matches!(writer.join(), Ok(Ok(()))) {
        return Err("Não foi possível abrir o PDF. Verifique se está protegido por senha.".into());
    }
    let text = String::from_utf8_lossy(&result.stdout);
    if text.trim().is_empty() {
        return Err("PDF sem texto selecionável. Cole o currículo no contexto.".into());
    }
    if text.len() > 100_000 {
        return Err("Texto muito longo. Selecione apenas as partes relevantes.".into());
    }
    Ok(text.trim().to_owned())
}

#[tauri::command]
pub async fn import_pdf(request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("Envie um PDF.".into());
    };
    let pdf = data.clone();
    tauri::async_runtime::spawn_blocking(move || extract(pdf))
        .await
        .map_err(|_| "Falha ao importar.")?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_invalid_pdf() {
        assert!(extract(b"not a PDF".to_vec()).is_err());
    }
}
