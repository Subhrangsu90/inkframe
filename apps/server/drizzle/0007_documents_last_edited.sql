-- Written by hand: drizzle-kit does not generate privileges. Storing an edit also
-- notes when the document was last edited.
GRANT SELECT ("updated_at"), UPDATE ("updated_at") ON "documents" TO "inkframe_system";
