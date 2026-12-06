import { z } from "zod";

export const DIET_DESCRIPTION_LIMIT = 5000;
export const dietDescriptionSchema = z.string().max(DIET_DESCRIPTION_LIMIT)
  .transform(description => description.replace(/\r\n?/g, "\n").trim());
