"use client";

import { memo, useState, useSyncExternalStore } from "react";
import { HistoryEditButton } from "../../components/journal-entry-dialog";
import { LocalTime } from "../meals/local-time";
import type { SymptomRecord } from "./schema";

const subscribe = () => () => {};
function Expandable({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return text.length > 120 ? <details className="expandable" onToggle={event => setExpanded(event.currentTarget.open)}><summary><span className="preview">{text.slice(0, 100)}…</span><span className="show-more">{expanded ? "Prikaži manje" : "Prikaži više"}</span></summary><p className="full-text">{text}</p></details> : <p className="full-text">{text}</p>;
}
export const SymptomHistory = memo(function SymptomHistory({ history, onEdit }: { history: SymptomRecord[]; onEdit: (symptom: SymptomRecord) => void }) {
  const local = useSyncExternalStore(subscribe, () => true, () => false);
  if (!history.length) return <div className="empty-history"><h2>Vaš dnevnik počinje prvim simptomom</h2><p>Još nema sačuvanih simptoma.</p><p>Dodirnite dugme za dodavanje simptoma.</p></div>;
  const dateFormat = local ? new Intl.DateTimeFormat("sr-Latn", { dateStyle: "full" }) : null;
  const timeFormat = local ? new Intl.DateTimeFormat("sr-Latn", { timeStyle: "short" }) : null;
  const groups = new Map<string, SymptomRecord[]>();
  for (const symptom of history) {
    const date = dateFormat?.format(new Date(symptom.startedAt)) ?? symptom.startedAt.slice(0, 10);
    const group = groups.get(date);
    if (group) group.push(symptom);
    else groups.set(date, [symptom]);
  }
  return <>
    <div className="desktop-history">
      <table>
        <caption className="sr-only">Privatna istorija simptoma</caption>
        <thead><tr><th>Početak</th><th>Simptom</th><th>Jačina</th><th>Napomena</th><th className="history-actions">Izmena</th></tr></thead>
        <tbody>{history.map(symptom => <tr key={symptom.id}>
          <td><LocalTime instant={symptom.startedAt} /></td>
          <td><span className="meal-name">{symptom.name}</span><p className="history-status">{symptom.endedAt ? "Završen" : "Aktivan"}</p></td>
          <td>{symptom.severity === null ? "—" : `${symptom.severity}/10`}</td>
          <td><Expandable text={symptom.note || "—"} /></td>
          <td className="history-actions"><HistoryEditButton id={symptom.id} label={`Izmeni simptom „${symptom.name}“`} onClick={() => onEdit(symptom)} /></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="mobile-history">{[...groups].map(([date, symptoms]) => <section key={date}>
      <h2 className="date-heading">{date}</h2>
      <ol>{symptoms.map(symptom => <li key={symptom.id}>
        <article className="meal-row">
          <time dateTime={symptom.startedAt}>{timeFormat?.format(new Date(symptom.startedAt)) ?? symptom.startedAt.slice(11, 16)}</time>
          <div>
            <h3>{symptom.name}</h3>
            <p>{symptom.endedAt ? "Završen" : "Aktivan"}</p>
            {symptom.severity !== null && <p>Jačina: {symptom.severity}/10</p>}
            {symptom.note && <div className="meal-note"><Expandable text={symptom.note} /></div>}
          </div>
          <HistoryEditButton id={symptom.id} label={`Izmeni simptom „${symptom.name}“`} onClick={() => onEdit(symptom)} />
        </article>
      </li>)}</ol>
    </section>)}</div>
  </>;
});
