CREATE POLICY "document_updates_insert_own" ON "document_updates" AS PERMISSIVE FOR INSERT TO "inkframe_app" WITH CHECK (user_id = (select nullif(current_setting('app.user_id', true), '')) and exists (select 1 from documents where documents.id = document_updates.document_id and documents.owner_id = (select nullif(current_setting('app.user_id', true), ''))));--> statement-breakpoint
CREATE POLICY "documents_delete_own" ON "documents" AS PERMISSIVE FOR DELETE TO "inkframe_app" USING (owner_id = (select nullif(current_setting('app.user_id', true), '')) and deleted_at is not null);--> statement-breakpoint
-- Written by hand: drizzle-kit does not generate privileges. A person can add the first
-- edit of their own document, but still can't read or change edits. What belongs to a
-- deleted document goes by cascade, which needs no privileges.
GRANT INSERT ON "document_updates" TO "inkframe_app";--> statement-breakpoint
GRANT DELETE ON "documents" TO "inkframe_app";
