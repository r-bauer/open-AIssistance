import { useState } from "react";

export type Entry = { date: number; question: string; answer: string };
const storageKey = "interview-history-v1";

function readHistory(): Entry[] {
  const entries = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
  if (!Array.isArray(entries) || entries.some(item => !item || typeof item.date !== "number" ||
    typeof item.question !== "string" || typeof item.answer !== "string")) {
    throw new Error("Histórico inválido");
  }
  return entries;
}

export function History({ entry }: { entry: Entry | null }) {
  const [entries, setEntries] = useState<Entry[] | null>(() => {
    try { return readHistory(); } catch { return null; }
  });
  const [error, setError] = useState("");
  function update(item: Entry, save: boolean) {
    try {
      const remaining = readHistory().filter(e => e.date !== item.date);
      const next = save ? [item, ...remaining] : remaining;
      localStorage.setItem(storageKey, JSON.stringify(next));
      setEntries(next);
      setError("");
    } catch {
      setError("Não foi possível atualizar o histórico local.");
    }
  }
  if (!entries) return <p role="alert">Histórico local indisponível.</p>;
  const saved = entries.some(e => e.date === entry?.date);
  return (
    <section className="history">
      {entry && <button type="button" className="secondary" disabled={saved}
        onClick={() => update(entry, true)}>{saved ? "Salvo neste computador" : "Salvar no histórico local"}</button>}
      {error && <p role="alert">{error}</p>}
      <details>
        <summary>Histórico ({entries.length})</summary>
        <p>Somente perguntas e respostas salvas por você. O histórico fica neste perfil, sem criptografia adicional.</p>
        {entries.map(item => (
          <details key={item.date}>
            <summary>{new Date(item.date).toLocaleString("pt-BR")} · {item.question}</summary>
            <p>{item.answer}</p>
            <button type="button" className="secondary" onClick={() => update(item, false)}>Excluir do histórico</button>
          </details>
        ))}
      </details>
    </section>
  );
}
