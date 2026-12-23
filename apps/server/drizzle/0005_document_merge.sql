CREATE TABLE "document_content" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"json" jsonb NOT NULL,
	"plain_text" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "document_content" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "document_states" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"state" "bytea" NOT NULL,
	"merged_at" timestamp (3) with time zone,
	"held_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "document_states" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "document_content" ADD CONSTRAINT "document_content_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_states" ADD CONSTRAINT "document_states_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "document_updates_delete_system" ON "document_updates" AS PERMISSIVE FOR DELETE TO "inkframe_system" USING (true);--> statement-breakpoint
CREATE POLICY "document_content_select_system" ON "document_content" AS PERMISSIVE FOR SELECT TO "inkframe_system" USING (true);--> statement-breakpoint
CREATE POLICY "document_content_insert_system" ON "document_content" AS PERMISSIVE FOR INSERT TO "inkframe_system" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "document_content_update_system" ON "document_content" AS PERMISSIVE FOR UPDATE TO "inkframe_system" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "document_states_select_system" ON "document_states" AS PERMISSIVE FOR SELECT TO "inkframe_system" USING (true);--> statement-breakpoint
CREATE POLICY "document_states_insert_system" ON "document_states" AS PERMISSIVE FOR INSERT TO "inkframe_system" WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "document_states_update_system" ON "document_states" AS PERMISSIVE FOR UPDATE TO "inkframe_system" USING (true) WITH CHECK (true);--> statement-breakpoint
-- Written by hand: drizzle-kit does not generate privileges. The merge job removes
-- edits it has merged, and never a document's state.
GRANT DELETE ON "document_updates" TO "inkframe_system";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "document_states", "document_content" TO "inkframe_system";
