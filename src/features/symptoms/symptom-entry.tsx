"use client";

import { JournalEntryEditor } from "../../components/journal-entry-dialog";
import type { SymptomRecord } from "./schema";
import { SymptomForm } from "./symptom-form";
import { SymptomHistory } from "./symptom-history";

export function SymptomEntry({ history }: { history: SymptomRecord[] }) {
  return <JournalEntryEditor<SymptomRecord>
    addButton={<button className="add-meal" aria-label="Dodaj simptom"><span aria-hidden="true" className="text-2xl">＋</span><svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h5l3-8 4 16 3-8h5" /></svg><span role="tooltip" className="add-tooltip">Dodaj simptom</span></button>}
    renderHistory={onEdit => <SymptomHistory history={history} onEdit={onEdit} />}
    renderForm={entry => <SymptomForm entry={entry} />}
  />;
}
