ALTER TABLE "meals" DROP CONSTRAINT "meals_meal_type_check";--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_meal_type_check" CHECK ("meals"."meal_type" IN ('breakfast', 'lunch', 'dinner', 'snack', 'other', 'drink', 'sweet'));
