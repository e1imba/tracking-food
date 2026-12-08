import { requireUser } from "../../../lib/auth/require-user";
import { readJournal } from "../../../features/meals/service";
import { latestMealSuggestions } from "../../../features/meals/suggestions";
import { MealEntry } from "../../../features/meals/meal-entry";
import { mealAiAvailability } from "../../../features/meals/ai-service";

export default async function MealsPage() {
  const user = await requireUser();
  const { catalog, history, rulesByFood } = await readJournal();
  return <>
    <MealEntry catalog={catalog} suggestions={latestMealSuggestions(history)} history={history} rulesByFood={rulesByFood}
      ai={mealAiAvailability(user.id)} />
  </>;
}
