import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Evita o Next tentar adivinhar a raiz do monorepo: há um package-lock.json
  // aqui (app/) e outro na raiz do repo (tests/ + playwright).
  outputFileTracingRoot: path.join(import.meta.dirname),
};

export default nextConfig;
