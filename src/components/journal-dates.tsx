"use client";

import { useState, useSyncExternalStore } from "react";
import { JournalIcon } from "./journal-icon";

function localDay(date: Date) {
  return [String(date.getFullYear()).padStart(4, "0"), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, "0")).join("-");
}

function calendarDate(day: string) {
  return new Date(`${day}T12:00:00`);
}

function shiftDay(day: string, offset: number) {
  const date = calendarDate(day);
  date.setDate(date.getDate() + offset);
  return localDay(date);
}

function weekDays(day: string) {
  const fromMonday = (calendarDate(day).getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, index) => shiftDay(day, index - fromMonday));
}

export function matchesDay(instant: string, day: string) {
  return day === "all" || localDay(new Date(instant)) === day;
}

const currentDay = () => localDay(new Date());

function subscribeDay(update: () => void) {
  let timer: number;
  function refresh() {
    window.clearTimeout(timer);
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    timer = window.setTimeout(refresh, midnight.getTime() - Date.now() + 100);
    update();
  }
  refresh();
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

const dayName = new Intl.DateTimeFormat("sr-Latn", { weekday: "short" });
const fullDate = new Intl.DateTimeFormat("sr-Latn", { dateStyle: "full" });
const monthName = new Intl.DateTimeFormat("sr-Latn", { month: "long", year: "numeric" });

export function useJournalDay() {
  const today = useSyncExternalStore(subscribeDay, currentDay, () => "");
  const [selection, select] = useState("today");
  return { today, selection, select, day: selection === "today" ? today : selection };
}

export function savedEntryMessage(message: string, instant: string, selection: string, matchesFilter: boolean,
  select: (value: string) => void) {
  const day = localDay(new Date(instant));
  const visibleDay = selection === "today" ? currentDay() : selection;
  const changedDay = visibleDay !== "all" && day !== visibleDay;
  if (changedDay) select(day);
  const dateNote = changedDay ? ` Prikazan datum: ${fullDate.format(calendarDate(day))}.` : "";
  return message + dateNote + (matchesFilter ? "" : " Aktivni filter skriva sačuvani unos.");
}

export function JournalDates({ today, selection, select }: ReturnType<typeof useJournalDay>) {
  // Browsing weeks preserves the current list until a specific date is chosen.
  const [browsed, setBrowsed] = useState<{ selection: string; day: string }>();
  const selected = selection === "today" ? today : selection;
  const anchor = (browsed?.selection === selection ? browsed.day : null) || (selected === "all" ? today : selected);

  function choose(value: string) {
    setBrowsed(undefined);
    select(value);
  }

  return <div className="journal-dates" role="group" aria-label="Datumi dnevnika">
    <div className="date-toolbar">
      <div className="week-navigation">
        <button type="button" className="icon-button secondary" aria-label="Prethodna nedelja" disabled={!anchor}
          onClick={() => setBrowsed({ selection, day: shiftDay(anchor, -7) })}><JournalIcon name="back" /></button>
        <p aria-live="polite">{anchor && monthName.format(calendarDate(anchor))}</p>
        <button type="button" className="icon-button secondary" aria-label="Sledeća nedelja" disabled={!anchor}
          onClick={() => setBrowsed({ selection, day: shiftDay(anchor, 7) })}><JournalIcon name="next" /></button>
      </div>
      <div className="date-shortcuts">
        <button type="button" className="secondary" aria-pressed={selection === "today"} onClick={() => choose("today")}>Danas</button>
        <button type="button" className="secondary" aria-pressed={selection === "all"} onClick={() => choose("all")}>Svi datumi</button>
        <input className="control date-picker" type="date" aria-label="Izaberi datum" value={selected === "all" ? "" : selected}
          onChange={event => { if (event.target.value) choose(event.target.value); }} />
      </div>
    </div>
    <div className="date-strip">{anchor && weekDays(anchor).map(day => {
      const date = calendarDate(day);
      return <button key={day} type="button" className="date-tile" aria-label={fullDate.format(date)}
        aria-current={day === today ? "date" : undefined} aria-pressed={day === selected} onClick={() => choose(day)}>
        <span>{dayName.format(date)}</span><strong>{date.getDate()}</strong>
      </button>;
    })}</div>
  </div>;
}
