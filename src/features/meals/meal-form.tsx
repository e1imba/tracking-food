"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createMeal, editMeal } from "../../app/actions/meals";
import { readMealAiDiet, requestMealSuggestion } from "../../app/actions/meal-ai";
import { EntryFormHeader, useJournalForm } from "../../components/journal-entry-dialog";
import { localDateTime, localTimeToInstant, mealFormSchema, nameSchema, normalizeFoodName, type MealFormValues } from "./schema";
import { Autocomplete } from "./autocomplete";
import { MEAL_TYPES, suggestedMealType, type MealRecord } from "./meal-types";
import { matchingMeals, type MealSuggestion } from "./suggestions";
import { MAX_AI_FOODS, MAX_AI_GUIDANCE, type AiDietPreview, type AiMealSuggestion } from "./ai-suggestion";

export function MealForm({ entry, catalog: initialCatalog, suggestions, aiMode = false, dietEnabled = false }: {
  entry: MealRecord | null;
  catalog: { id: string; name: string }[];
  suggestions: MealSuggestion[];
  aiMode?: boolean;
  dietEnabled?: boolean;
}) {
  const { onClose, onDirtyChange, onSavingChange, onSuccess } = useJournalForm();
  const [initialTime] = useState(() => localDateTime(entry ? new Date(entry.occurredAt) : new Date()));
  const legacyType = entry?.mealType === null;
  const [manualType, setManualType] = useState(false);
  const { register, handleSubmit, getValues, setValue, control, formState: { errors, isSubmitting, dirtyFields } } = useForm<MealFormValues>({
    resolver: zodResolver(mealFormSchema.refine(values => legacyType || values.mealType !== "", { path: ["mealType"] })),
    defaultValues: {
      name: entry?.name ?? "", note: entry?.note ?? "", localTime: initialTime,
      mealType: entry ? entry.mealType ?? "" : suggestedMealType(initialTime),
    },
  });
  const [selected, setSelected] = useState<string[]>(() => entry?.foodIds ?? []);
  const [newFoods, setNewFoods] = useState<string[]>([]);
  const [foodName, setFoodName] = useState("");
  const [foodFeedback, setFoodFeedback] = useState("");
  const [message, setMessage] = useState("");
  const [suggestion, setSuggestion] = useState<AiMealSuggestion>();
  const [guidance, setGuidance] = useState("");
  const [plan, setPlan] = useState<AiDietPreview | null>();
  const [useDiet, setUseDiet] = useState(false);
  const [dietLoading, setDietLoading] = useState(false);
  const [dietMessage, setDietMessage] = useState("");
  const [generating, setGenerating] = useState(false);
  const [aiMessage, setAiMessage] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const draftVersion = useRef(0);
  const inFlight = useRef(false);
  const planning = aiMode && !suggestion;
  const catalog = suggestion
    ? [...new Map([...suggestion.foods, ...initialCatalog].map(food => [food.id, food])).values()]
    : initialCatalog;
  const mealName = useWatch({ control, name: "name" });
  const initialFoods = entry?.foodIds ?? [];
  const foodsChanged = newFoods.length > 0 || selected.length !== initialFoods.length || selected.some(id => !initialFoods.includes(id));
  const dirty = !!(manualType || dirtyFields.name || dirtyFields.note || dirtyFields.localTime || dirtyFields.mealType ||
    foodsChanged || foodName || guidance || useDiet);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => { onSavingChange(isSubmitting); }, [isSubmitting, onSavingChange]);
  useLayoutEffect(() => {
    if (aiMode && !planning) form.current?.querySelector("h2")?.focus();
  }, [aiMode, planning]);
  // A tab close/refresh deserves the same protection as closing the panel.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const query = normalizeFoodName(foodName);
  const existing = query ? catalog.find(food => normalizeFoodName(food.name) === query) : undefined;
  const alreadyAdded = (existing && selected.includes(existing.id)) || newFoods.some(name => normalizeFoodName(name) === query);
  const foodLimit = planning ? MAX_AI_FOODS : 100;
  const limitReached = selected.length + newFoods.length >= foodLimit;
  const foodProblem = alreadyAdded ? "Namirnica je već dodata."
    : limitReached && query ? `Možete dodati najviše ${foodLimit} namirnica.` : "";
  const matches = query ? catalog.filter(food => !selected.includes(food.id) && normalizeFoodName(food.name).includes(query)) : [];
  const selectedFoods = new Map(catalog.map(food => [food.id, food.name]));
  entry?.foodIds.forEach((id, index) => selectedFoods.set(id, entry.foods[index]));

  function selectFood(id: string) {
    if (limitReached) return;
    draftVersion.current++;
    setSelected(ids => [...new Set([...ids, id])]);
    setFoodName("");
    setFoodFeedback(`Dodato: ${catalog.find(food => food.id === id)?.name}.`);
  }

  function addFood() {
    const parsed = nameSchema.safeParse(foodName);
    if (!parsed.success || existing || alreadyAdded || limitReached) return;
    setNewFoods(names => [...names, parsed.data]);
    setFoodName("");
    setFoodFeedback(`Dodato: ${parsed.data}.`);
  }
  async function showDiet() {
    setDietLoading(true);
    setDietMessage("");
    try {
      const result = await readMealAiDiet();
      if (result.ok) setPlan(result.plan);
      else setDietMessage(result.message);
    } catch {
      setDietMessage("Plan ishrane nije učitan. Pokušajte ponovo.");
    } finally {
      setDietLoading(false);
    }
  }

  async function generateSuggestion() {
    if (inFlight.current || !selected.length) return;
    const { localTime, mealType } = getValues();
    try {
      localTimeToInstant(localTime);
    } catch {
      setAiMessage("Proverite lokalni datum i vreme obroka.");
      return;
    }
    const version = draftVersion.current;
    inFlight.current = true;
    setGenerating(true);
    setAiMessage("");
    try {
      const result = await requestMealSuggestion({
        foodIds: selected, useDiet: dietEnabled && useDiet,
        dietVersion: dietEnabled && useDiet ? plan?.version : undefined, guidance, mealType, localTime,
      });
      if (version !== draftVersion.current) {
        setAiMessage("Unos je izmenjen. Zatražite novi predlog sa trenutnim izborom.");
      } else if (result.ok) {
        const next = result.suggestion;
        setValue("name", next.name, { shouldDirty: true });
        setValue("note", next.note, { shouldDirty: true });
        setSelected(next.foods.map(food => food.id));
        setFoodName("");
        setFoodFeedback("");
        setGuidance("");
        setUseDiet(false);
        setPlan(undefined);
        setSuggestion(next);
      } else {
        if ("dietChanged" in result && result.dietChanged) {
          setUseDiet(false);
          setPlan(undefined);
        }
        setAiMessage(result.message);
      }
    } catch {
      setAiMessage("AI predlog trenutno nije dostupan. Pokušajte ponovo.");
    } finally {
      inFlight.current = false;
      setGenerating(false);
    }
  }
  const saveLabel = isSubmitting ? "Čuvanje…" : "Sačuvaj obrok";
  const foodFields = <fieldset className="foods-field"><legend>Namirnice {!planning && <span>(opciono)</span>}</legend>
    <Autocomplete label={planning ? "Pretraži katalog namirnica" : "Pretraži ili dodaj namirnicu"}
      value={foodName} options={matches}
      onChange={value => { setFoodName(value); setFoodFeedback(""); }} onSelect={selectFood}
      inputProps={{ maxLength: 200, "aria-describedby": "foods-help foods-feedback", "data-entry-autofocus": planning || undefined }}
      emptyMessage={planning ? "Nema odgovarajućih namirnica u katalogu." : undefined}
      addAction={!planning && query && !existing && !alreadyAdded && !limitReached ? { label: "Dodaj namirnicu", onAdd: addFood } : undefined} />
    <p id="foods-feedback" className={foodProblem ? "field-help" : "sr-only"} aria-live="polite">
      {foodProblem || foodFeedback}
    </p>
    <div className="selected-foods" aria-label="Izabrane namirnice">
      {selected.map(id => {
        const name = selectedFoods.get(id);
        return <button type="button" key={id} className="food-chip" aria-label={`Ukloni ${name}`} onClick={() => {
          draftVersion.current++;
          setSelected(ids => ids.filter(foodId => foodId !== id)); setFoodFeedback("");
        }}>{name}<span aria-hidden="true">×</span></button>;
      })}
      {newFoods.map(name => <button type="button" key={name} className="food-chip" aria-label={`Ukloni ${name}`} onClick={() => { setNewFoods(newFoods.filter(food => food !== name)); setFoodFeedback(""); }}>{name} (nova)<span aria-hidden="true">×</span></button>)}
    </div>
    <p id="foods-help" className="field-help">{planning
      ? catalog.length ? `Izaberite do ${MAX_AI_FOODS} polaznih namirnica.` : "Prvo dodajte namirnice na stranici Namirnice."
      : "Izaberite iz predloga ili dodajte novu namirnicu dugmetom +."}</p>
  </fieldset>;
  return <form ref={form} className="entry-form" onChangeCapture={planning ? () => { draftVersion.current++; } : undefined}
    onSubmit={planning ? event => event.preventDefault() : handleSubmit(async values => {
    setMessage("");
    onSavingChange(true);
    try {
      const foodSelection = { foodIds: selected, newFoods };
      const instant = entry && values.localTime === initialTime ? entry.occurredAt : localTimeToInstant(values.localTime);
      const result = entry ? await editMeal({
        id: entry.id,
        name: dirtyFields.name && values.name !== entry.name ? values.name : undefined,
        mealType: values.mealType && values.mealType !== entry.mealType ? values.mealType : undefined,
        note: dirtyFields.note && values.note.trim() !== (entry.note ?? "") ? values.note : undefined,
        // An untouched wall-clock minute must not rewrite the stored instant.
        occurredAt: values.localTime !== initialTime ? instant : undefined,
        foodSelection: foodsChanged ? foodSelection : undefined,
      }) : await createMeal({ name: values.name, mealType: values.mealType, note: values.note,
        occurredAt: instant, ...foodSelection });
      if (result.ok) onSuccess(result.message, instant, { kind: "meal", mealType: values.mealType || null });
      else setMessage(result.message);
    } catch { setMessage("Obrok nije sačuvan. Proverite lokalni datum i vreme i pokušajte ponovo."); }
    finally { onSavingChange(false); }
  })}>
    <EntryFormHeader title={aiMode ? "AI predlog obroka" : entry ? "Izmeni obrok" : "Novi obrok"}
      description={planning ? "Izaberite namirnice za predlog." : "Sačuvajte obrok u svoj privatni dnevnik."}
      saveLabel={saveLabel} isSubmitting={isSubmitting} saveDisabled={planning} onClose={onClose} />
    <p className="entry-save-status" role="status">{message}</p>
    <div className="form-scroll"><fieldset disabled={isSubmitting} className="min-w-0">
      {planning ? foodFields : <><Autocomplete label="Naziv obroka" value={mealName} options={matchingMeals(suggestions, mealName)}
        onChange={value => setValue("name", value, { shouldDirty: true })}
        onSelect={id => {
          const meal = suggestions.find(meal => meal.id === id)!;
          setValue("name", meal.name, { shouldDirty: true });
          setSelected([...meal.foodIds]); setNewFoods([]); setFoodName(""); setFoodFeedback("");
        }} inputProps={{ ...register("name"), required: true, maxLength: 200,
          "aria-invalid": !!errors.name, "aria-describedby": errors.name ? "name-error" : undefined }}
        emptyMessage="Nema ranijih obroka. Možete sačuvati novi naziv." />
      {errors.name && <span id="name-error" role="alert">Unesite naziv (do 200 znakova).</span>}</>}
      <label className="field" htmlFor="meal-type">Tip obroka</label><select id="meal-type" {...register("mealType", { onChange: () => { if (!entry) setManualType(true); } })}
        className="control" aria-invalid={!!errors.mealType} required={!legacyType}>
        {legacyType && <option value="">Bez tipa</option>}
        {Object.entries(MEAL_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      {!entry && !manualType && <button type="button" className="secondary mt-2" onClick={() => setManualType(true)}>
        Zadrži predloženi tip
      </button>}
      {errors.mealType && <span role="alert">Izaberite tip obroka.</span>}
      {!planning && foodFields}
      <label className="field">Datum i vreme<input {...register("localTime", { onChange: event => {
        if (!entry && !manualType) setValue("mealType", suggestedMealType(event.target.value));
      } })} type="datetime-local" required aria-invalid={!!errors.localTime} aria-describedby="time-help" className="control" />{errors.localTime && <span role="alert">Unesite datum i vreme.</span>}</label>
      <p id="time-help" className="field-help">Lokalno vreme vašeg uređaja. Možete uneti raniji obrok.</p>
      {planning ? <section className="ai-meal-fields" aria-label="Smernice za predlog">
        {dietEnabled && plan === undefined && <button type="button" className="secondary" disabled={dietLoading || generating} onClick={showDiet}>
          {dietLoading ? "Učitavanje plana…" : "Prikaži plan ishrane"}
        </button>}
        {dietEnabled && plan === null && <p className="field-help">Nemate sačuvan plan. Predlog možete dobiti i bez njega.</p>}
        {dietEnabled && plan && <div className="ai-diet-preview">
          <p className="full-text">{plan.description}</p>
          <label className="ai-diet-choice"><input type="checkbox" checked={useDiet} onChange={event => setUseDiet(event.target.checked)} />
            Pošalji ovaj plan Google-u uz predlog
          </label>
        </div>}
        {dietMessage && <p role="status" className="diet-error">{dietMessage}</p>}
        <label className="field">AI smernica (opciono)<textarea value={guidance} rows={2} maxLength={MAX_AI_GUIDANCE}
          className="control" onChange={event => setGuidance(event.target.value)} /></label>
        <p className="field-help">Google Gemini dobija nazive namirnica iz kataloga, tip, lokalno vreme i unetu smernicu.</p>
        <button type="button" className="primary" disabled={generating || !selected.length} onClick={generateSuggestion}>
          {generating ? "Pripremam predlog…" : "Predloži obrok"}
        </button>
        <p role="status" className="ai-meal-message">{aiMessage}</p>
      </section> : <>
        <label className="field">Napomena (opciono)<textarea {...register("note")} maxLength={5000} rows={3} className="control" aria-invalid={!!errors.note} />{errors.note && <span role="alert">Napomena može imati do 5000 znakova.</span>}</label>
      </>}
    </fieldset></div>
    {!planning && <footer className="form-footer"><button className="primary" disabled={isSubmitting} type="submit">{saveLabel}</button></footer>}
  </form>;
}
