import { existsSync } from "node:fs";
import path from "node:path";
import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";

const raiz = path.resolve(process.cwd(), "../..");
const envRaiz = path.join(raiz, ".env");
// Em desenvolvimento local o .env fica na raiz do monorepo; no container as variáveis vêm do compose.
if (existsSync(envRaiz)) process.loadEnvFile(envRaiz);

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: raiz,
  transpilePackages: ["@financeiro/shared"],
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withSerwist(nextConfig);
