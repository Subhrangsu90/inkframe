CREATE POLICY "document_updates_select_system" ON "document_updates" AS PERMISSIVE FOR SELECT TO "inkframe_system" USING (true);--> statement-breakpoint
-- Written by hand: drizzle-kit does not generate privileges.
GRANT SELECT ON "document_updates" TO "inkframe_system";
