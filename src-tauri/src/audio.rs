use super::*;
use std::{
    io::Read,
    process::{Child, Command, Stdio},
    sync::Mutex,
};
use tauri::ipc::Channel;
use tokio::sync::mpsc;

const RATE: u32 = 16000;
const BLOCK: usize = RATE as usize * 2 * 8;
const URL: &str = "https://api.groq.com/openai/v1/audio/transcriptions";

#[derive(Default)]
pub struct Recorder(Mutex<Vec<Child>>);

fn terminate(children: &mut Vec<Child>) {
    for mut child in children.drain(..) {
        let _ = child.kill();
        let _ = child.wait();
    }
}

impl Recorder {
    pub fn stop(&self) {
        terminate(&mut self.0.lock().unwrap());
    }
}

#[tauri::command]
pub fn stop_recording(recorder: tauri::State<'_, Recorder>) {
    recorder.stop();
}

fn wav(pcm: &[u8]) -> Vec<u8> {
    let size = pcm.len() as u32;
    let mut out = b"RIFF".to_vec();
    out.extend((size + 36).to_le_bytes());
    out.extend(b"WAVEfmt ");
    out.extend(16u32.to_le_bytes());
    out.extend(1u16.to_le_bytes());
    out.extend(1u16.to_le_bytes());
    out.extend(RATE.to_le_bytes());
    out.extend((RATE * 2).to_le_bytes());
    out.extend(2u16.to_le_bytes());
    out.extend(16u16.to_le_bytes());
    out.extend(b"data");
    out.extend(size.to_le_bytes());
    out.extend(pcm);
    out
}

#[derive(Deserialize, Copy, Clone, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Microphone,
    System,
    Both,
}

impl Source {
    fn inputs(self) -> Vec<Self> {
        match self {
            Self::Both => vec![Self::System, Self::Microphone],
            source => vec![source],
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::System => "System",
            Self::Microphone => "Mic",
            Self::Both => unreachable!("combined source must be split first"),
        }
    }
}

enum Event {
    Speech(Source, Vec<u8>),
    End(bool),
    Failure(String),
}

fn device_serial(info: &str, source: Source) -> Option<u64> {
    let prop = |name: &str| {
        info.lines().find_map(|line| {
            let (k, v) = line.trim().trim_start_matches('*').trim().split_once('=')?;
            (k.trim() == name).then(|| v.trim().trim_matches('"'))
        })
    };
    let class = prop("media.class")?;
    if !matches!(
        (source, class),
        (Source::System, "Audio/Sink")
            | (Source::Microphone, "Audio/Source" | "Audio/Source/Virtual")
    ) {
        return None;
    }
    prop("object.serial")?.parse().ok().filter(|id| *id > 0)
}

fn recorder_command(source: Source) -> Result<Command, String> {
    let mut cmd = Command::new("/usr/bin/pw-record");
    let (device,properties,error) = match source {
        Source::System => ("@DEFAULT_AUDIO_SINK@", "--properties={ stream.capture.sink = true node.dont-reconnect = true node.dont-fallback = true }","Saída indisponível. Confira os fones ou alto-falantes."),
        Source::Microphone => ("@DEFAULT_AUDIO_SOURCE@", "--properties={ node.dont-reconnect = true node.dont-fallback = true }","Selecione um microfone nas configurações de som do Ubuntu."),
        Source::Both => return Err("Selecione uma fonte individual.".into()),
    };
    let serial = Command::new("/usr/bin/wpctl")
        .args(["inspect", device])
        .env_remove("GROQ_API_KEY")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| device_serial(&String::from_utf8_lossy(&o.stdout), source))
        .ok_or(error)?;
    cmd.arg(format!("--target={serial}")).arg(properties);
    cmd.args(["--raw", "--rate=16000", "--channels=1", "--format=s16", "-"])
        .env_remove("GROQ_API_KEY")
        .stdin(Stdio::null())
        .stdout(Stdio::piped());
    Ok(cmd)
}

fn capture(
    mut input: impl Read,
    tx: &mpsc::Sender<Event>,
    automatic: bool,
    source: Source,
    meeting: bool,
) -> bool {
    let mut remaining = (if meeting { 90 * 60 } else { 180 }) * RATE as usize * 2;
    let mut pauses = pauses::Pauses::default();
    let chunk = if automatic {
        pauses::FRAME_BYTES
    } else {
        BLOCK
    };
    let send = |pcm| {
        if tx.try_send(Event::Speech(source, pcm)).is_err() {
            let _ = tx.blocking_send(Event::Failure(
                "A transcrição atrasou. Reinicie a captura.".into(),
            ));
            return false;
        }
        true
    };
    let mut buffer = vec![0; chunk];
    while remaining > 0 {
        let target = remaining.min(chunk);
        let mut n = 0;
        while n < target {
            match input.read(&mut buffer[n..target]) {
                Ok(0) => break,
                Ok(count) => n += count,
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(_) => {
                    let _ = tx.blocking_send(Event::Failure("Erro na captura de áudio.".into()));
                    return false;
                }
            }
        }
        let block = &buffer[..n & !1];
        if automatic {
            if let Some(pcm) = pauses.feed(block) {
                if !send(pcm) {
                    return false;
                }
            }
        } else if n >= 3200
            && block
                .chunks_exact(2)
                .any(|pair| i16::from_le_bytes([pair[0], pair[1]]).unsigned_abs() > 100)
        {
            if !send(block.to_vec()) {
                return false;
            }
        }
        remaining -= n;
        if n < target {
            break;
        }
    }
    if let Some(pcm) = pauses.finish() {
        send(pcm);
    }
    remaining == 0
}

#[derive(Deserialize)]
struct Transcript {
    language: String,
    text: String,
}

impl Transcript {
    fn supported_text(self) -> String {
        match self.language.trim().to_ascii_lowercase().as_str() {
            "en" | "english" | "pt" | "portuguese" | "pt-br" | "pt-pt" => self.text,
            _ => String::new(),
        }
    }
}

async fn transcribe(key: &str, pcm: &[u8]) -> Result<String, String> {
    use reqwest::multipart::{Form, Part};
    let file = Part::bytes(wav(pcm))
        .file_name("fala.wav")
        .mime_str("audio/wav")
        .unwrap();
    let form = Form::new()
        .part("file", file)
        .text("model", "whisper-large-v3-turbo")
        // Omit the language hint so each utterance is detected independently.
        .text("response_format", "verbose_json");
    let response = http_client()?
        .post(URL)
        .bearer_auth(key)
        .multipart(form)
        .timeout(Duration::from_secs(25))
        .send()
        .await
        .map_err(|_| "Falha ao conectar ao Whisper.")?;
    if !response.status().is_success() {
        return Err(status_error(response.status()));
    }
    response
        .json::<Transcript>()
        .await
        .map(Transcript::supported_text)
        .map_err(|_| "Falha ao ler a transcrição.".into())
}

#[tauri::command]
pub async fn record(
    recorder: tauri::State<'_, Recorder>,
    key: tauri::State<'_, ApiKey>,
    source: Source,
    automatic: bool,
    meeting: bool,
    on_text: Channel<String>,
) -> Result<(), String> {
    let token = key.get()?;
    if !meeting && source == Source::Both {
        return Err("Selecione uma única fonte para entrevistas.".into());
    }
    let (tx, mut rx) = mpsc::channel(if meeting { 8 } else { 3 });
    {
        let mut active = recorder.0.lock().unwrap();
        if !active.is_empty() {
            return Err("Já existe uma gravação ativa.".into());
        }
        let mut streams = Vec::new();
        for input in source.inputs() {
            let child = recorder_command(input).and_then(|mut command| {
                command.spawn().map_err(|_| {
                    "Captura indisponível. Verifique o PipeWire no Ubuntu.".to_string()
                })
            });
            match child {
                Ok(mut child) => {
                    streams.push((input, child.stdout.take().unwrap()));
                    active.push(child);
                }
                Err(err) => {
                    terminate(&mut active);
                    return Err(err);
                }
            }
        }
        for (input, stdout) in streams {
            let tx = tx.clone();
            std::thread::spawn(move || {
                let limit = capture(stdout, &tx, automatic || meeting, input, meeting);
                let _ = tx.blocking_send(Event::End(limit));
            });
        }
    }
    drop(tx);
    let result = async {
        let mut heard = false;
        while let Some(event) = rx.recv().await {
            let stopped = recorder.0.lock().unwrap().is_empty();
            if meeting && stopped { return Ok(()); }
            match event {
                Event::Failure(message) => return Err(message),
                Event::End(limit) => {
                    if !limit && !stopped {
                        return Err("Fonte de áudio desconectada. Verifique o dispositivo e reinicie a captura.".into());
                    }
                    break;
                }
                Event::Speech(input, pcm) => {
                    let text = transcribe(token, &pcm).await?;
                    let text = text.trim();
                    if text.is_empty() {continue;}
                    if meeting && recorder.0.lock().unwrap().is_empty() {return Ok(());}
                    heard = true;
                    let message = if meeting {format!("[{}] {}",input.label(),text)} else {text.to_owned()};
                    on_text.send(message).map_err(|_| "Janela fechada.")?;
                }
            }
        }
        if !heard {
            return Err("Nenhuma fala em inglês ou português detectada. Confira o áudio e o volume.".into());
        }
        Ok(())
    }.await;
    recorder.stop();
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn auto_detected_transcripts_are_limited_to_english_and_portuguese() {
        for (language, expected) in [
            ("English", "Hi"),
            ("en", "Hi"),
            ("portuguese", "Hi"),
            ("pt", "Hi"),
            ("spanish", ""),
        ] {
            let transcript = Transcript {
                language: language.into(),
                text: "Hi".into(),
            };
            assert_eq!(transcript.supported_text(), expected);
        }
    }

    #[test]
    fn only_valid_sinks_can_be_targeted() {
        let info = "* media.class = \"Audio/Sink\"\n * object.serial = \"65\"";
        assert_eq!(device_serial(info, Source::Microphone), None);
        assert_eq!(
            device_serial(&info.replace("Sink", "Source"), Source::Microphone),
            Some(65)
        );
        assert_eq!(device_serial(info, Source::System), Some(65));
        assert_eq!(
            device_serial(&info.replace("Sink", "Source"), Source::System),
            None
        );
        assert_eq!(
            device_serial(&info.replace("65", "0"), Source::System),
            None
        );
    }
    #[test]
    fn pcm_header() {
        let data = wav(&[0, 1, 2, 3]);
        assert_eq!(&data[0..4], b"RIFF");
        assert_eq!(&data[24..28], &16000u32.to_le_bytes());
        assert_eq!(&data[40..44], &4u32.to_le_bytes());
        assert_eq!(&data[44..], &[0, 1, 2, 3]);
    }
    #[test]
    fn chunks_skip_silence_keep_tail() {
        let (tx, mut rx) = mpsc::channel(3);
        let mut sound = vec![0; BLOCK];
        sound.extend(vec![8; BLOCK + 6400]);
        capture(sound.as_slice(), &tx, false, Source::Microphone, false);
        assert!(
            matches!(rx.try_recv(),Ok(Event::Speech(Source::Microphone, pcm)) if pcm.len()==BLOCK)
        );
        assert!(
            matches!(rx.try_recv(),Ok(Event::Speech(Source::Microphone, pcm)) if pcm.len()==6400)
        );
        assert!(rx.try_recv().is_err());
    }

    #[test]
    fn meeting_keeps_microphone_and_system_separate() {
        let (tx, mut rx) = mpsc::channel(3);
        let sound = vec![7; 640 * 20];
        for source in Source::Both.inputs() {
            capture(sound.as_slice(), &tx, true, source, true);
        }
        assert!(matches!(
            rx.try_recv(),
            Ok(Event::Speech(Source::System, _))
        ));
        assert!(matches!(
            rx.try_recv(),
            Ok(Event::Speech(Source::Microphone, _))
        ));
    }
}
