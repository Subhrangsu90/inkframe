CREATE TABLE "images" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" text,
	"document_id" uuid,
	"storage_key" text NOT NULL,
	"type" text,
	"size" integer,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "images_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "images_checked_together" CHECK ((type is null) = (size is null))
);
--> statement-breakpoint
ALTER TABLE "images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "images_document_idx" ON "images" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "images_owner_idx" ON "images" USING btree ("owner_id");--> statement-breakpoint
CREATE POLICY "images_select_readable" ON "images" AS PERMISSIVE FOR SELECT TO "inkframe_app" USING (exists (select 1 from documents where documents.id = images.document_id));--> statement-breakpoint
CREATE POLICY "images_insert_own" ON "images" AS PERMISSIVE FOR INSERT TO "inkframe_app" WITH CHECK (owner_id = (select nullif(current_setting('app.user_id', true), '')) and exists (select 1 from documents where documents.id = images.document_id));--> statement-breakpoint
CREATE POLICY "images_update_own" ON "images" AS PERMISSIVE FOR UPDATE TO "inkframe_app" USING (owner_id = (select nullif(current_setting('app.user_id', true), ''))) WITH CHECK (owner_id = (select nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
-- Written by hand: drizzle-kit does not generate privileges. No DELETE, and an image
-- can't move to another document, person or file. inkframe_system gets nothing until
-- the clean-up needs it.
GRANT SELECT, INSERT ON "images" TO "inkframe_app";--> statement-breakpoint
GRANT UPDATE ("type", "size") ON "images" TO "inkframe_app";
