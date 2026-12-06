"use client";

import { JournalEntryEditor } from "../../components/journal-entry-dialog";
import type { ScoringRules } from "../foods/scoring";
import type { MealSuggestion } from "./suggestions";
import { MealForm } from "./meal-form";
import { MealHistory } from "./meal-history";
import type { MealRecord } from "./meal-types";

export function MealEntry({ catalog, suggestions, history, rulesByFood }: {
  catalog: { id: string; name: string }[];
  suggestions: MealSuggestion[];
  history: MealRecord[];
  rulesByFood: Record<string, ScoringRules>;
}) {
  return <JournalEntryEditor<MealRecord>
    addButton={<button className="add-meal" aria-label="Dodaj obrok"><span aria-hidden="true" className="text-2xl">＋</span><svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3v6m3-6v6m-6-6v6c0 3 6 3 6 0M5 12v9M17 3c-3 3-4 7-3 10h4M18 3v18" /></svg><span role="tooltip" className="add-tooltip">Dodaj obrok</span></button>}
    renderHistory={onEdit => <MealHistory history={history} rulesByFood={rulesByFood} onEdit={onEdit} />}
    renderForm={entry => <MealForm entry={entry} catalog={catalog} suggestions={suggestions} />}
  />;
}
