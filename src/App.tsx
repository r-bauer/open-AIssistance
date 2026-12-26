import { Meeting } from "./Meeting";
import { History, Entry } from "./History";
import { invoke } from "@tauri-apps/api/core";
import { FormEvent, useState, useEffect } from "react";
import { Bot, CircleCheck, Cloud, HardDrive, LoaderCircle, Send, Mic, Square, Volume2, Minimize2, Maximize2 } from "lucide-react";
import { askCopilot, Provider, ReplyLanguage, AudioSource, record, stopRecording } from "./lib/copilot";

const initialContext = `Vaga: Desenvolvedor(a) de Software\nExperiência: descreva aqui seu currículo, projetos e resultados.`;

const providerDefaults: Record<Provider, string> = {
  groq: "openai/gpt-oss-20b",
  ollama: "qwen3:4b"
};

export default function App() {
  const ubuntu = navigator.userAgent.includes("Linux");
  const [meeting, setMeeting] = useState(ubuntu);
  const [meetingActive, setMeetingActive] = useState(false);
  const [provider, setProvider] = useState<Provider>("groq");
  const [replyLanguage, setReplyLanguage] = useState<ReplyLanguage>("en");
  const [model, setModel] = useState(providerDefaults.groq);
  const [context, setContext] = useState(initialContext);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [audio, setAudio] = useState<"idle" | "recording" | "finishing">("idle");
  const [source, setSource] = useState<AudioSource>("microphone");
  const [automatic, setAutomatic] = useState(false);
  const [compact, setCompact] = useState(false);
  const [pending, setPending] = useState(0);
  const [recent, setRecent] = useState<Entry[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [importing, setImporting] = useState(false);
  const busy = importing || loading || audio !== "idle";

  useEffect(() => {
    if (audio !== "recording") return;
    const timer = window.setInterval(() => setSeconds(s => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [audio]);

  async function importPdf(file: File) {
    if (busy) return;
    setError("");
    setImporting(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("O limite é de 10 MB.");
      const text = await invoke<string>("import_pdf", new Uint8Array(await file.arrayBuffer()));
      setContext(old => (old === initialContext ? "" : old.trimEnd() + "\n\n") + "Currículo:\n" + text);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setImporting(false);
    }
  }

  async function toggleCompact() {
    try {
      await invoke("compact_window", { compact: !compact });
      setCompact(!compact);
    } catch {
      setError("Não foi possível ajustar a janela.");
    }
  }

  async function toggleCapture() {
    if (audio === "recording") {
      setAudio("finishing");
      try {
        await stopRecording();
      } catch (cause) {
        setAudio("recording");
        setError(String(cause));
      }
      return;
    }
    if (busy) return;
    setError("");
    setEntry(null);
    setAnswer("");
    setSeconds(0);
    setAudio("recording");
    let queue = Promise.resolve();
    let waiting = 0;
    let failed = false;
    if (automatic) {
      setRecent([]);
      setQuestion("");
    }
    try {
      await record(source, automatic, text => {
        if (!automatic) {
          setQuestion(current => [current.trimEnd(), text].filter(Boolean).join(" "));
          return;
        }
        if (failed) return;
        if (waiting >= 4) {
          failed = true;
          setError("Muitas perguntas pendentes. Captura interrompida.");
          void stopRecording().catch(err => setError(String(err)));
          return;
        }
        setPending(++waiting);
        queue = queue.then(async () => {
          if (!failed) {
            setQuestion(text);
            try {
              const response = await generate(text);
              setRecent(old => [response, ...old].slice(0, 10));
            } catch (cause) {
              failed = true;
              setError(String(cause));
              await stopRecording().catch(err => setError(String(err)));
            }
          }
          setPending(--waiting);
        });
      });
    } catch (cause) {
      setError(String(cause));
    } finally {
      setAudio("finishing");
      await queue;
      setAudio("idle");
    }
  }

  function changeProvider(nextProvider: Provider) {
    setProvider(nextProvider);
    setModel(providerDefaults[nextProvider]);
    setEntry(null);
    setAnswer("");
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || busy) return;
    setError("");
    try {
      await generate(question);
    } catch (cause) {
      setError(String(cause));
    }
  }

  async function generate(prompt: string) {
    setEntry(null);
    setAnswer("");
    setLoading(true);
    try {
      const result = await askCopilot({ provider, replyLanguage, model, question: prompt, context }, text => setAnswer(current => current + text));
      setAnswer(result);
      const item = { date: Date.now(), question: prompt, answer: result };
      setEntry(item);
      return item;
    } finally {
      setLoading(false);
    }
  }

  const isCloud = meeting || provider === "groq";

  return (
    <main className={compact ? "shell compact" : "shell"}>
      <header>
        <div className="brand"><Bot size={24} /><span>open-AIssistance</span></div>
        <button type="button" className="sizeToggle" onClick={toggleCompact}>
          {compact ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
          {compact ? "Expandir" : "Compactar"}
        </button>
        {ubuntu && <nav className="mode" aria-label="Modo do assistente">
          <button disabled={busy || meetingActive} aria-pressed={meeting} onClick={() => setMeeting(true)}>Reunião</button>
          <button disabled={busy || meetingActive} aria-pressed={!meeting} onClick={() => setMeeting(false)}>Entrevista</button>
        </nav>}
        <div className="status">
          {isCloud ? <Cloud size={16} /> : <CircleCheck size={16} />}
          {isCloud ? "Groq Cloud" : "Local e privado"}
        </div>
      </header>

      {meeting ? <Meeting active={meetingActive} setActive={setMeetingActive}
        language={replyLanguage} setLanguage={setReplyLanguage} /> : <>
      <section className="hero">
        <p className="eyebrow">SIMULADOR DE ENTREVISTAS</p>
        <h1>Pratique sua <span>entrevista</span></h1>
        <p>Personalize o contexto, revise a pergunta e gere uma sugestão de resposta.</p>
      </section>

      <section className="workspace">
        <aside className="panel">
          <label>Provedor
            <select disabled={busy} value={provider} onChange={(event) => changeProvider(event.target.value as Provider)}>
              <option value="groq">Groq Cloud — rápido</option>
              <option value="ollama">Ollama — local</option>
            </select>
          </label>
          <label>Modelo
            <input disabled={busy} value={model} onChange={(event) => setModel(event.target.value)} />
          </label>
          {ubuntu && <label className="pdf">{importing ? "Extraindo texto…" : "Importar currículo em PDF"}
            <input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importPdf(file);
            }} />
          </label>}
          <label>Contexto da entrevista
            <textarea disabled={busy} value={context} onChange={(event) => setContext(event.target.value)} rows={8} />
          </label>
          <div className="privacy">
            {isCloud ? <Cloud size={18} /> : <HardDrive size={18} />}
            <span>{isCloud
              ? "O contexto e a pergunta serão enviados ao Groq. A chave permanece no backend do aplicativo."
              : "O contexto é processado pelo modelo instalado no seu computador."}</span>
          </div>
        </aside>

        <form className="panel conversation" onSubmit={submit}>
          <label className="language">Idioma da resposta
            <select disabled={busy} value={replyLanguage} onChange={event => setReplyLanguage(event.target.value as ReplyLanguage)}>
              <option value="en">Inglês</option>
              <option value="pt">Português</option>
              <option value="auto">Automático · seguir a pergunta</option>
            </select>
          </label>
          <label>Pergunta do entrevistador
            <textarea disabled={busy} value={question} onChange={(event) => { setQuestion(event.target.value); setEntry(null); setAnswer(""); }} rows={compact ? 2 : 3} placeholder="Ex.: Tell me about a difficult problem you solved." autoFocus />
          </label>
          {isCloud && ubuntu && (
            <section className="microphone">
              <div className="captureOptions">
                <label>Fonte de áudio
                  <select disabled={busy} value={source} onChange={event => setSource(event.target.value as AudioSource)}>
                    <option value="microphone">Microfone</option>
                    <option value="system">Áudio do sistema</option>
                  </select>
                </label>
                <label>Após uma pausa
                  <select disabled={busy} value={automatic ? "auto" : "manual"} onChange={event => setAutomatic(event.target.value === "auto")}>
                    <option value="manual">Revisar texto</option>
                    <option value="auto">Gerar resposta</option>
                  </select>
                </label>
              </div>
              <button type="button" onClick={toggleCapture} className={audio === "recording" ? "live" : ""}
                disabled={audio === "finishing" || (audio === "idle" && (importing || loading || (automatic && !model.trim())))}>
                {audio === "recording" ? <Square size={16} /> : source === "system" ? <Volume2 size={17} /> : <Mic size={17} />}
                {audio === "recording" ? `Parar gravação · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
                  : audio === "finishing" ? "Finalizando…" : automatic ? "Iniciar sessão automática" : "Gravar pergunta"}
              </button>
              <p>Detecção automática de inglês e português. Use com consentimento. {source === "system" ? "Todo o som da saída padrão, incluindo outros aplicativos, será enviado ao Groq." : "O áudio do microfone será enviado ao Groq."}
                {automatic ? " Após 1,2 s de pausa, o contexto e a fala transcrita serão enviados para gerar uma resposta." : " Revise a transcrição antes de gerar a resposta."} Limite de 3 min.</p>
            </section>
          )}
          {automatic && audio !== "idle" && <div className="activity" role="status">
            {loading ? "Gerando resposta…" : audio === "recording" ? "Aguardando fala e pausa…" : "Concluindo sessão…"}
            {pending > 1 && ` · ${pending - 1} na fila`}
          </div>}
          {(!automatic || audio === "idle") && <button disabled={busy || !question.trim() || !model.trim()}>
            {loading ? <LoaderCircle className="spin" size={18} /> : <Send size={18} />}
            {loading ? (answer ? "Gerando resposta…" : "Analisando…") : "Gerar sugestão"}
          </button>}
          <div className="answer" aria-live="polite">
            <span>Sugestão de resposta</span>
            {error && <p className="error" role="alert">{error}</p>}
            <p>{answer || (!error && !loading && "Sua sugestão aparecerá aqui.")}</p>
          </div>
          {recent.length > 0 && <details className="recent">
            <summary>Últimas respostas da sessão ({recent.length})</summary>
            {recent.map(item => <button key={item.date} type="button" disabled={busy} onClick={() => {
              setEntry(item); setQuestion(item.question); setAnswer(item.answer); setError("");
            }}>{item.question}</button>)}
          </details>}
          <History entry={entry} />
        </form>
      </section>
      </>}
    </main>
  );
}
