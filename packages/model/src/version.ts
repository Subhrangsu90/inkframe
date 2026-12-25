/**
 * The version of the document schema. Every schema change bumps it and adds a
 * migration with a fixture test (product plan, section 4.3). The server refuses
 * a client whose version is older than the document's.
 */
export const SCHEMA_VERSION = 7;
