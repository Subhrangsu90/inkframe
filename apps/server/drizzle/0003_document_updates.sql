CREATE TABLE "document_updates" (
	"seq" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "document_updates_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"document_id" uuid NOT NULL,
	"update" "bytea" NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "document_updates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "document_updates" ADD CONSTRAINT "document_updates_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_updates_document_idx" ON "document_updates" USING btree ("document_id","seq");--> statement-breakpoint
CREATE POLICY "document_updates_insert_system" ON "document_updates" AS PERMISSIVE FOR INSERT TO "inkframe_system" WITH CHECK (true);--> statement-breakpoint
-- Written by hand: drizzle-kit does not generate privileges. The write queue only
-- adds rows. Reading and deleting are granted with the code that needs them.
GRANT INSERT ON "document_updates" TO "inkframe_system";
