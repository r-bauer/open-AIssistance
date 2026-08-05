import { FormEvent, useState } from "react";
import { Bot, CircleCheck, LoaderCircle, Send, ShieldCheck } from "lucide-react";
import { askCopilot } from "./lib/ollama";

const initialContext = `Vaga: Desenvolvedor(a) de Software\nExperiência: descreva aqui seu currículo, projetos e resultados.`;

export default function App() {
  const [model, setModel] = useState("qwen3:4b");
  const [context, setContext] = useState(initialContext);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      setAnswer(await askCopilot({ model, question, context }));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="shell">
      <header>
        <div className="brand"><Bot size={24} /><span>open-AIssistance</span></div>
        <div className="status"><CircleCheck size={16} /> Local e privado</div>
      </header>

      <section className="hero">
        <p className="eyebrow">MVP OPEN SOURCE</p>
        <h1>Pratique respostas melhores,<br /><span>sem enviar dados para a nuvem.</span></h1>
        <p>Um esboço funcional conectado ao Ollama, pensado para simulações e sessões consentidas.</p>
      </section>

      <section className="workspace">
        <aside className="panel">
          <label>Modelo Ollama
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="qwen3:4b" />
          </label>
          <label>Contexto da entrevista
            <textarea value={context} onChange={(e) => setContext(e.target.value)} rows={13} />
          </label>
          <div className="privacy"><ShieldCheck size={18} /><span>O contexto é processado pelo modelo instalado no seu computador.</span></div>
        </aside>

        <form className="panel conversation" onSubmit={submit}>
          <label>Pergunta do entrevistador
            <textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={4} placeholder="Ex.: Conte sobre um problema difícil que você resolveu." autoFocus />
          </label>
          <button disabled={loading || !question.trim()}>
            {loading ? <LoaderCircle className="spin" size={18} /> : <Send size={18} />}
            {loading ? "Analisando..." : "Gerar sugestão"}
          </button>
          <div className="answer" aria-live="polite">
            <span>Sugestão de resposta</span>
            {error ? <p className="error">{error}</p> : <p>{answer || "A resposta aparecerá aqui, estruturada de forma objetiva e fiel ao contexto fornecido."}</p>}
          </div>
        </form>
      </section>
    </main>
  );
}
