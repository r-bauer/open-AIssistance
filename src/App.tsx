import { FormEvent, useState } from "react";
import { Bot, CircleCheck, Cloud, HardDrive, LoaderCircle, Send, ShieldCheck } from "lucide-react";
import { askCopilot, Provider } from "./lib/copilot";

const initialContext = `Vaga: Desenvolvedor(a) de Software\nExperiência: descreva aqui seu currículo, projetos e resultados.`;

const providerDefaults: Record<Provider, string> = {
  groq: "openai/gpt-oss-20b",
  ollama: "qwen3:4b"
};

export default function App() {
  const [provider, setProvider] = useState<Provider>("groq");
  const [model, setModel] = useState(providerDefaults.groq);
  const [context, setContext] = useState(initialContext);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function changeProvider(nextProvider: Provider) {
    setProvider(nextProvider);
    setModel(providerDefaults[nextProvider]);
    setAnswer("");
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      setAnswer(await askCopilot({ provider, model, question, context }));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setLoading(false);
    }
  }

  const isCloud = provider === "groq";

  return (
    <main className="shell">
      <header>
        <div className="brand"><Bot size={24} /><span>open-AIssistance</span></div>
        <div className="status">
          {isCloud ? <Cloud size={16} /> : <CircleCheck size={16} />}
          {isCloud ? "Groq Cloud" : "Local e privado"}
        </div>
      </header>

      <section className="hero">
        <p className="eyebrow">MVP OPEN SOURCE</p>
        <h1>Pratique respostas melhores,<br /><span>com IA local ou na nuvem.</span></h1>
        <p>Escolha velocidade com Groq ou privacidade local com Ollama para simulações e sessões consentidas.</p>
      </section>

      <section className="workspace">
        <aside className="panel">
          <label>Provedor
            <select value={provider} onChange={(event) => changeProvider(event.target.value as Provider)}>
              <option value="groq">Groq Cloud — rápido</option>
              <option value="ollama">Ollama — local</option>
            </select>
          </label>
          <label>Modelo
            <input value={model} onChange={(event) => setModel(event.target.value)} />
          </label>
          <label>Contexto da entrevista
            <textarea value={context} onChange={(event) => setContext(event.target.value)} rows={11} />
          </label>
          <div className="privacy">
            {isCloud ? <Cloud size={18} /> : <HardDrive size={18} />}
            <span>{isCloud
              ? "O contexto e a pergunta serão enviados ao Groq. A chave permanece no backend do aplicativo."
              : "O contexto é processado pelo modelo instalado no seu computador."}</span>
          </div>
        </aside>

        <form className="panel conversation" onSubmit={submit}>
          <label>Pergunta do entrevistador
            <textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={4} placeholder="Ex.: Conte sobre um problema difícil que você resolveu." autoFocus />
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
