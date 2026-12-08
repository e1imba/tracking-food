CREATE TABLE "meal_suggestion_usage" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"usage_day" date NOT NULL,
	"request_count" integer NOT NULL,
	CONSTRAINT "meal_suggestion_usage_count_check" CHECK ("meal_suggestion_usage"."request_count" > 0)
);
--> statement-breakpoint
ALTER TABLE "meal_suggestion_usage" ADD CONSTRAINT "meal_suggestion_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;