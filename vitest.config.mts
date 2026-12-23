import { defineConfig } from "vitest/config";
import path from "node:path";

// Testes unitários ficam em tests/unit/ (pasta do A3), mas podem importar
// código de app/src/ — por isso o alias espelha o tsconfig do app.
export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./app/src"),
    },
  },
});
