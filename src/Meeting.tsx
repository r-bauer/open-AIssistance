import { useEffect, useRef, useState } from "react";
import { Headphones, Lightbulb, Pause, Radio, Trash2 } from "lucide-react";
import { askCopilot, AudioSource, record, ReplyLanguage, stopRecording } from "./lib/copilot";

type Props = {
  active: boolean;
  setActive: (active: boolean) => void;
  language: ReplyLanguage;
  setLanguage: (language: ReplyLanguage) => void;
};
type Turn = { text: string; time: string };
type Tip = { time: string; text: string; topic: string };
const defaultBrief = "Help me identify open questions, dependencies and next steps.";
const timeNow = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function Meeting({ active, setActive, language, setLanguage }: Props) {
  const [brief, setBrief] = useState(defaultBrief);
  const [source, setSource] = useState<AudioSource | "both">("both");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [tips, setTips] = useState<Tip[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [partial, setPartial] = useState("");
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [stopping, setStopping] = useState(false);
  const session = useRef(0);
  const paused = !active && turns.length > 0;

  useEffect(() => {
    if (!active) return;
    const start = Date.now();
    const tick = window.setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(tick);
  }, [active]);

  async function pause() {
    ++session.current;
    setStopping(true);
    setThinking(false);
    setPartial("");
    try {
      await stopRecording();
    } catch (cause) {
      setError("Não foi possível confirmar a pausa. Feche a janela para interromper a captura. " + String(cause));
      setStopping(false);
    }
  }

  async function start() {
    if (!authorized || active) return;
    const id = ++session.current;
    setActive(true);
    setError("");
    setElapsed(0);
    let conversation = turns;
    let pending: Turn[] = [];
    let processing = false;

    // Coalesce speech arriving during a request. Only actual conversation goes into memory.
    async function suggest() {
      if (processing || id !== session.current) return;
      processing = true;
      setThinking(true);
      try {
        while (pending.length && id === session.current) {
          const batch = pending;
          pending = [];
          const question = batch.map(t => t.text).join("\n");
          const earlier = conversation.slice(0, -batch.length).map(t => t.text).join("\n").slice(-6000);
          let draft = "";
          setPartial("");
          const answer = await askCopilot({
            meeting: true, provider: "groq", replyLanguage: language,
            model: "openai/gpt-oss-20b", question,
            context: brief.trim() + "\n\nRECENT TURNS\n" + earlier
          }, part => {
            if (id !== session.current) return;
            draft += part;
            if (!"[WAIT]".startsWith(draft.trim())) setPartial(draft);
          });
          if (id !== session.current) return;
          setPartial("");
          const text = answer.trim();
          if (text && text !== "[WAIT]") {
            const tip = { time: timeNow(), text, topic: question };
            setTips(old => old[0]?.text === text ? old : [tip, ...old].slice(0, 10));
          }
        }
      } catch (cause) {
        if (id === session.current) {
          setError(String(cause));
          await pause();
        }
      } finally {
        processing = false;
        if (id === session.current) setThinking(false);
      }
    }

    try {
      await record(source, true, text => {
        if (id !== session.current) return;
        const turn = { text, time: timeNow() };
        conversation = [...conversation, turn].slice(-20);
        setTurns(conversation);
        pending = [...pending, turn].slice(-20);
        void suggest();
      }, true);
    } catch (cause) {
      if (id === session.current) setError(String(cause));
    } finally {
      ++session.current;
      setActive(false);
      setStopping(false);
      setThinking(false);
      setPartial("");
    }
  }

  function clear() {
    setTurns([]);
    setTips([]);
    setAuthorized(false);
    setElapsed(0);
    setError("");
    setBrief(defaultBrief);
  }

  const timer = Math.floor(elapsed / 60) + ":" + String(elapsed % 60).padStart(2, "0");
  return (
    <section className="meeting">
      <div className="meetingBar">
        <div>
          <strong><Radio size={17}/> {active ? (stopping ? "Pausando…" : "Captura ativa · " + timer) : paused ? "Reunião pausada" : "Assistente de reunião"}</strong>
          <small>Groq · {source === "both" ? "Sistema e microfone" : source === "system" ? "Sistema" : "Microfone"} · {language === "en" ? "Inglês" : language === "pt" ? "Português" : "Automático"}</small>
        </div>
        {active ? <button className="stop" onClick={pause} disabled={stopping}><Pause size={16}/>Pausar</button>
          : <button onClick={start} disabled={!authorized}><Headphones size={17}/>{paused ? "Retomar" : "Iniciar reunião"}</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="meetingGrid">
        <div className="panel settings" hidden={active}>
          <label>Pauta e objetivo
            <textarea rows={4} maxLength={3000} value={brief} onChange={e => setBrief(e.target.value)} />
          </label>
          <label>Fonte de áudio
            <select value={source} onChange={e => setSource(e.target.value as typeof source)}>
              <option value="both">Sistema e microfone</option>
              <option value="system">Áudio do sistema</option>
              <option value="microphone">Microfone</option>
            </select>
          </label>
          <label>Idioma das sugestões
            <select value={language} onChange={e => setLanguage(e.target.value as ReplyLanguage)}>
              <option value="en">Inglês</option><option value="pt">Português</option><option value="auto">Automático</option>
            </select>
          </label>
          <p>O Groq recebe o áudio selecionado, a pauta e trechos recentes. A saída do sistema inclui outros aplicativos. Use fones para evitar eco. Até 90 min por captura.</p>
          <label className="permission"><input type="checkbox" checked={authorized} onChange={e => setAuthorized(e.target.checked)} />Tenho autorização para captar a conversa e enviá-la ao Groq.</label>
          <button className="secondary" onClick={clear}><Trash2 size={15}/>Encerrar e limpar</button>
        </div>
        <div className="panel liveNotes">
          <div className="noteTitle"><Lightbulb size={18}/>Sugestão {thinking && <small role="status">Analisando…</small>}</div>
          <div className="currentTip" aria-live="polite">
            <p>{partial || tips[0]?.text || "Quando surgir uma questão relevante, a sugestão aparecerá aqui."}</p>
            {!partial && tips.length > 0 && <small>{tips[0].time} · {tips[0].topic}</small>}
          </div>
          <h3>Conversa recente</h3>
          <div className="turns">
            {turns.length === 0 && <p>{active ? "Ouvindo. A transcrição aparece após uma pausa." : "A captura está desligada."}</p>}
            {turns.slice().reverse().map((turn, i) => <p key={turns.length-i}>
              <b>{turn.time} · {turn.text.startsWith("[Mic]") ? "Microfone" : "Sistema"}</b>
              {turn.text.replace(/^\[(Mic|System)\] /, "")}
            </p>)}
          </div>
          {tips.length > 1 && <details><summary>Sugestões anteriores ({tips.length - 1})</summary>
            {tips.slice(1).map((tip,i) => <p key={i}>{tip.time} · {tip.text}</p>)}
          </details>}
          <small>Os últimos 20 trechos e até 10 sugestões ficam na memória até limpar, trocar de modo ou fechar.</small>
        </div>
      </div>
    </section>
  );
}
