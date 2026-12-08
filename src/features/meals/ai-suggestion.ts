export const MAX_AI_FOODS = 20;
export const MAX_AI_GUIDANCE = 300;

export type AiDietPreview = { description: string; version: string };
export type AiMealSuggestion = {
  name: string;
  foods: { id: string; name: string }[];
  note: string;
};
