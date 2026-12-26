CREATE TABLE "document_images" (
	"document_id" uuid NOT NULL,
	"image_id" uuid NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_images_document_id_image_id_pk" PRIMARY KEY("document_id","image_id")
);
--> statement-breakpoint
ALTER TABLE "document_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "document_images" ADD CONSTRAINT "document_images_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_images" ADD CONSTRAINT "document_images_image_id_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."images"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_images_image_idx" ON "document_images" USING btree ("image_id");--> statement-breakpoint
CREATE POLICY "document_images_select_readable" ON "document_images" AS PERMISSIVE FOR SELECT TO "inkframe_app" USING (exists (select 1 from documents where documents.id = document_images.document_id));--> statement-breakpoint
-- Written by hand. Whether the current person can already open an image: one of their
-- documents shows it, or they have just added it and no document shows it yet. A
-- function, because policies that ask each other's tables never end. It runs as
-- inkframe_owner, so it checks the person itself, and it only answers yes or no.
CREATE FUNCTION "can_open_image"("wanted" uuid) RETURNS boolean
	LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
	AS $$
		SELECT EXISTS (
			SELECT 1 FROM public.documents d
			WHERE d.owner_id = nullif(current_setting('app.user_id', true), '')
				AND (
					d.id IN (SELECT di.document_id FROM public.document_images di WHERE di.image_id = wanted)
					OR d.id = (SELECT i.document_id FROM public.images i WHERE i.id = wanted)
				)
		) OR EXISTS (
			SELECT 1 FROM public.images i
			WHERE i.id = wanted
				AND i.owner_id = nullif(current_setting('app.user_id', true), '')
				AND i.document_id IS NULL
				AND NOT EXISTS (SELECT 1 FROM public.document_images di WHERE di.image_id = wanted)
		)
	$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "can_open_image"(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "can_open_image"(uuid) TO "inkframe_app";--> statement-breakpoint
CREATE POLICY "document_images_insert_own" ON "document_images" AS PERMISSIVE FOR INSERT TO "inkframe_app" WITH CHECK (exists (select 1 from documents where documents.id = document_images.document_id and documents.owner_id = (select nullif(current_setting('app.user_id', true), ''))) and can_open_image(image_id));--> statement-breakpoint
ALTER POLICY "images_select_readable" ON "images" TO inkframe_app USING (exists (select 1 from document_images where document_images.image_id = images.id) or exists (select 1 from documents where documents.id = images.document_id));--> statement-breakpoint
ALTER POLICY "images_insert_own" ON "images" TO inkframe_app WITH CHECK (owner_id = (select nullif(current_setting('app.user_id', true), '')) and (document_id is null or exists (select 1 from documents where documents.id = images.document_id)));--> statement-breakpoint
-- Written by hand: drizzle-kit does not generate privileges. Links are made and read,
-- never changed. inkframe_system gets nothing until the clean-up needs it.
GRANT SELECT, INSERT ON "document_images" TO "inkframe_app";--> statement-breakpoint
-- Every image so far is shown by the document it was added to.
INSERT INTO "document_images" ("document_id", "image_id", "created_at")
	SELECT "document_id", "id", "created_at" FROM "images" WHERE "document_id" IS NOT NULL;
