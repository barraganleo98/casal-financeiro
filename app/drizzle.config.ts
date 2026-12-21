import { defineConfig } from "drizzle-kit";

// Só usado para introspecção/typecheck (drizzle-kit studio) — migrations
// de verdade são hand-authored em supabase/migrations/, não geradas daqui.
// Ver docs/SCHEMA.md: schema muda primeiro lá, essa pasta espelha depois.
export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "../supabase/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
});
