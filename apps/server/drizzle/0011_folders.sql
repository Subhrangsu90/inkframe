CREATE TABLE "folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"parent_id" uuid,
	"name" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "folders_id_owner_unique" UNIQUE("id","owner_id"),
	CONSTRAINT "folders_not_in_itself" CHECK (parent_id <> id)
);
--> statement-breakpoint
ALTER TABLE "folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "folder_id" uuid;--> statement-breakpoint
ALTER TABLE "folders" ADD CONSTRAINT "folders_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folders" ADD CONSTRAINT "folders_parent_owner_fk" FOREIGN KEY ("parent_id","owner_id") REFERENCES "public"."folders"("id","owner_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "folders_owner_idx" ON "folders" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "folders_parent_idx" ON "folders" USING btree ("parent_id");--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_folder_owner_fk" FOREIGN KEY ("folder_id","owner_id") REFERENCES "public"."folders"("id","owner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documents_folder_updated_idx" ON "documents" USING btree ("folder_id","updated_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE POLICY "folders_own" ON "folders" AS PERMISSIVE FOR ALL TO "inkframe_app" USING (owner_id = (select nullif(current_setting('app.user_id', true), ''))) WITH CHECK (owner_id = (select nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
-- Written by hand: drizzle-kit does not generate privileges. A folder never gets another
-- owner. inkframe_system gets nothing.
GRANT SELECT, INSERT, DELETE ON "folders" TO "inkframe_app";--> statement-breakpoint
GRANT UPDATE ("parent_id", "name") ON "folders" TO "inkframe_app";--> statement-breakpoint
GRANT UPDATE ("folder_id") ON "documents" TO "inkframe_app";
