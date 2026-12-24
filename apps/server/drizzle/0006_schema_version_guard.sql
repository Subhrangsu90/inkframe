CREATE POLICY "documents_select_system" ON "documents" AS PERMISSIVE FOR SELECT TO "inkframe_system" USING (true);--> statement-breakpoint
CREATE POLICY "documents_update_system" ON "documents" AS PERMISSIVE FOR UPDATE TO "inkframe_system" USING (true) WITH CHECK (true);--> statement-breakpoint
-- Written by hand: drizzle-kit does not generate privileges. Only the version, never
-- a title or an owner.
GRANT SELECT ("id", "schema_version"), UPDATE ("schema_version") ON "documents" TO "inkframe_system";
