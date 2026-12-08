"use client";

import { useState } from "react";
import { JournalDates, matchesDay, savedEntryMessage, useJournalDay } from "../../components/journal-dates";
import { JournalEntryEditor } from "../../components/journal-entry-dialog";
import { normalizeFoodName } from "../meals/schema";
import type { SymptomRecord } from "./schema";
import { SymptomForm } from "./symptom-form";
import { SymptomHistory } from "./symptom-history";

export function SymptomEntry({ history }: { history: SymptomRecord[] }) {
  const dates = useJournalDay();
  const [name, setName] = useState("");
  const [status, setStatus] = useState("all");
  const query = normalizeFoodName(name);
  const matchesFilters = (symptom: Pick<SymptomRecord, "name" | "endedAt">) =>
    normalizeFoodName(symptom.name).includes(query) &&
    (status === "all" || status === (symptom.endedAt === null ? "active" : "ended"));
  const visible = dates.day ? history.filter(symptom => matchesDay(symptom.startedAt, dates.day) && matchesFilters(symptom)) : [];

  return <JournalEntryEditor<SymptomRecord> title="Simptomi" addLabel="Dodaj simptom"
    afterSave={(message, instant, values) => savedEntryMessage(message, instant, dates.selection,
      values.kind === "symptom" && matchesFilters(values), dates.select)}
    renderHistory={onEdit => <>
      <JournalDates {...dates} />
      <div className="history-filters" role="group" aria-label="Filteri simptoma">
        <label className="field">Pretraži simptome
          <input type="search" className="control" value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label className="field">Status
          <select className="control" value={status} onChange={event => setStatus(event.target.value)}>
            <option value="all">Svi statusi</option><option value="active">Aktivni</option><option value="ended">Završeni</option>
          </select>
        </label>
        {(name || status !== "all") && <button type="button" className="secondary" onClick={() => {
          setName("");
          setStatus("all");
        }}>Resetuj filtere</button>}
      </div>
      {dates.day && (history.length && !visible.length
        ? <div className="empty-history"><h2>Nema simptoma za ovaj izbor</h2><p>Izaberite drugi datum ili promenite filtere.</p></div>
        : <SymptomHistory history={visible} onEdit={onEdit} />)}
    </>}
    renderForm={entry => <SymptomForm entry={entry} />}
  />;
}
