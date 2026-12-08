"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createSymptom, editSymptom } from "../../app/actions/symptoms";
import { EntryFormHeader, useJournalForm } from "../../components/journal-entry-dialog";
import { localDateTime, localTimeToInstant } from "../meals/schema";
import { symptomFormSchema, type SymptomFormValues, type SymptomRecord } from "./schema";

export function SymptomForm({ entry }: { entry: SymptomRecord | null }) {
  const { onClose, onDirtyChange, onSavingChange, onSuccess } = useJournalForm();
  const [initialTime] = useState(() => localDateTime(entry ? new Date(entry.startedAt) : new Date()));
  const { register, handleSubmit, formState: { dirtyFields, errors, isSubmitting, isDirty } } = useForm<SymptomFormValues>({
    resolver: zodResolver(symptomFormSchema), defaultValues: {
      name: entry?.name ?? "", note: entry?.note ?? "", localTime: initialTime, severity: entry?.severity?.toString() ?? "",
    },
  });
  const [message, setMessage] = useState("");
  useEffect(() => { onDirtyChange(isDirty); }, [isDirty, onDirtyChange]);
  useEffect(() => { onSavingChange(isSubmitting); }, [isSubmitting, onSavingChange]);
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);
  const saveLabel = isSubmitting ? "Čuvanje…" : "Sačuvaj simptom";
  return <form className="entry-form" onSubmit={handleSubmit(async values => {
    setMessage("");
    onSavingChange(true);
    try {
      const severity = values.severity === "" ? null : Number(values.severity);
      const instant = entry && values.localTime === initialTime ? entry.startedAt : localTimeToInstant(values.localTime);
      const result = entry ? await editSymptom({
        id: entry.id,
        name: dirtyFields.name && values.name !== entry.name ? values.name : undefined,
        note: dirtyFields.note && values.note.trim() !== (entry.note ?? "") ? values.note : undefined,
        severity: severity !== entry.severity ? severity : undefined,
        startedAt: values.localTime !== initialTime ? instant : undefined,
      }) : await createSymptom({ name: values.name, note: values.note, startedAt: instant, severity });
      if (result.ok) onSuccess(result.message, instant, { kind: "symptom", name: values.name, endedAt: entry?.endedAt ?? null });
      else setMessage(result.message);
    } catch { setMessage("Simptom nije sačuvan. Proverite lokalni datum i vreme i pokušajte ponovo."); }
    finally { onSavingChange(false); }
  })}>
    <EntryFormHeader title={entry ? "Izmeni simptom" : "Novi simptom"} description="Sačuvajte simptom u svoj privatni dnevnik."
      saveLabel={saveLabel} isSubmitting={isSubmitting} onClose={onClose} />
    <p className="entry-save-status" role="status">{message}</p>
    <div className="form-scroll"><fieldset disabled={isSubmitting} className="min-w-0">
      <label className="field">Naziv simptoma<input {...register("name")} required maxLength={200} className="control" aria-invalid={!!errors.name} aria-describedby={errors.name ? "symptom-name-error" : undefined} /></label>
      {errors.name && <span id="symptom-name-error" role="alert">Unesite naziv (do 200 znakova).</span>}
      <label className="field">Datum i vreme početka<input {...register("localTime")} type="datetime-local" required className="control" aria-invalid={!!errors.localTime} aria-describedby="symptom-time-help" /></label>
      {errors.localTime && <span role="alert">Unesite datum i vreme početka.</span>}
      <p id="symptom-time-help" className="field-help">Lokalno vreme vašeg uređaja. Možete uneti raniji početak.</p>
      <label className="field">Jačina (opciono)<input {...register("severity")} type="number" min={1} max={10} step={1} className="control" aria-invalid={!!errors.severity} aria-describedby="severity-help" /></label>
      <p id="severity-help" className="field-help">Od 1 do 10, ili ostavite prazno.</p>
      {errors.severity && <span role="alert">Unesite ceo broj od 1 do 10.</span>}
      <label className="field">Napomena (opciono)<textarea {...register("note")} maxLength={5000} rows={3} className="control" aria-invalid={!!errors.note} /></label>
      {errors.note && <span role="alert">Napomena može imati do 5000 znakova.</span>}
    </fieldset></div>
    <footer className="form-footer"><button className="primary" disabled={isSubmitting} type="submit">{saveLabel}</button></footer>
  </form>;
}
