import { requireUser } from "../../../lib/auth/require-user";
import { readJournal } from "../../../features/meals/service";
import { latestMealSuggestions } from "../../../features/meals/suggestions";
import { MealEntry } from "../../../features/meals/meal-entry";
import { mealAiAvailability } from "../../../features/meals/ai-service";

export default async function MealsPage() {
  const user = await requireUser();
  const { catalog, history, rulesByFood } = await readJournal();
  return <>
    <header className="page-heading"><p className="eyebrow">Vaš lični dnevnik</p><h1>Obroci</h1><p>Ocene pokazuju usklađenost sa vašim pravilima ishrane.</p></header>
    <MealEntry catalog={catalog} suggestions={latestMealSuggestions(history)} history={history} rulesByFood={rulesByFood}
      ai={mealAiAvailability(user.id)} />
  </>;
}
