"use client";

import { useState } from "react";
import { JournalDates, matchesDay, savedEntryMessage, useJournalDay } from "../../components/journal-dates";
import { JournalEntryEditor } from "../../components/journal-entry-dialog";
import type { ScoringRules } from "../foods/scoring";
import type { MealSuggestion } from "./suggestions";
import { MealForm } from "./meal-form";
import { MealHistory } from "./meal-history";
import { MEAL_TYPES, type MealRecord } from "./meal-types";

export function MealEntry({ catalog, suggestions, history, rulesByFood, ai }: {
  catalog: { id: string; name: string }[];
  suggestions: MealSuggestion[];
  history: MealRecord[];
  rulesByFood: Record<string, ScoringRules>;
  ai: { dietEnabled: boolean } | null;
}) {
  const dates = useJournalDay();
  const [type, setType] = useState("all");
  const matchesType = (mealType: string | null) => type === "all" || type === (mealType ?? "legacy");
  const visible = dates.day ? history.filter(meal => matchesDay(meal.occurredAt, dates.day) && matchesType(meal.mealType)) : [];
  return <JournalEntryEditor<MealRecord> title="Obroci" addLabel="Dodaj obrok"
    alternateAdd={ai ? {
      label: "AI predlog obroka",
      renderForm: () => <MealForm aiMode dietEnabled={ai.dietEnabled} entry={null} catalog={catalog} suggestions={suggestions} />,
    } : undefined}
    afterSave={(message, instant, values) => savedEntryMessage(message, instant, dates.selection,
      values.kind === "meal" && matchesType(values.mealType), dates.select)}
    renderHistory={onEdit => <>
      <JournalDates {...dates} />
      <div className="history-filters" role="group" aria-label="Filteri obroka">
        <label className="field">Tip u istoriji
          <select className="control" value={type} onChange={event => setType(event.target.value)}>
            <option value="all">Svi tipovi</option>
            {Object.entries(MEAL_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            <option value="legacy">Bez tipa</option>
          </select>
        </label>
        {type !== "all" && <button type="button" className="secondary" onClick={() => setType("all")}>Resetuj filtere</button>}
      </div>
      {dates.day && (history.length && !visible.length
        ? <div className="empty-history"><h2>Nema obroka za ovaj izbor</h2><p>Izaberite drugi datum ili promenite filter.</p></div>
        : <MealHistory history={visible} rulesByFood={rulesByFood} onEdit={onEdit} />)}
    </>}
    renderForm={entry => <MealForm entry={entry} catalog={catalog} suggestions={suggestions} />}
  />;
}
