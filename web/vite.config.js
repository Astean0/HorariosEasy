import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Las variables de Supabase se leen del .env.local de la raíz del repositorio,
// el mismo archivo que usaba la versión anterior (prefijo NEXT_PUBLIC_).
// `npm run demo` reemplaza el cliente de Supabase por uno en memoria (demo/supabaseFalso.js).
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  envDir: "..",
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  server: { port: 3000 },
  resolve: {
    alias: mode === "demo" ? [{ find: /^(\.\.?\/)+(lib\/)?supabase\.js$/, replacement: fileURLToPath(new URL("./demo/supabaseFalso.js", import.meta.url)) }] : [],
  },
}));
