"use client";

import { useState, useTransition } from "react";
import { saveDiet } from "../../app/actions/diet";
import { useJournalDraft } from "../../components/journal-shell";
import { DIET_DESCRIPTION_LIMIT } from "./schema";

export function DietForm({ description }: { description: string }) {
  const [saved, setSaved] = useState(description);
  const [draft, setDraft] = useState(description);
  const [result, setResult] = useState<Awaited<ReturnType<typeof saveDiet>> | null>(null);
  const [pending, startTransition] = useTransition();
  const changed = draft.trim() !== saved;
  useJournalDraft(changed);

  return <form className="diet-form" onSubmit={event => {
    event.preventDefault();
    if (!changed || pending) return;
    setResult(null);
    startTransition(async () => {
      try {
        const response = await saveDiet(draft);
        if (response.ok) {
          const description = draft.trim();
          setSaved(description);
          setDraft(description);
        }
        setResult(response);
      } catch {
        setResult({ ok: false, message: "Izmene nisu sačuvane. Pokušajte ponovo." });
      }
    });
  }}>
    <label htmlFor="diet-description" className="field">Smernice ishrane</label>
    <p id="diet-help" className="field-help">Opišite koje namirnice birate, ograničavate ili izbegavate, kako ih pripremate i kada vam odgovaraju. Do 5000 znakova.</p>
    <textarea id="diet-description" name="description" aria-describedby="diet-help" className="control"
      rows={9} maxLength={DIET_DESCRIPTION_LIMIT} value={draft} readOnly={pending}
      onChange={event => {
        setDraft(event.target.value);
        setResult(null);
      }} />
    <div className="diet-actions">
      <button className="primary" type="submit" disabled={pending || !changed}>Sačuvaj izmene</button>
      <p role="status">{pending ? "Čuvanje…" : result?.ok ? result.message : ""}</p>
    </div>
    {result && !result.ok && <p role="alert" className="diet-error">{result.message}</p>}
  </form>;
}
