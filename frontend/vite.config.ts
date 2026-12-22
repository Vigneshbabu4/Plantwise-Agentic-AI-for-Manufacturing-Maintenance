import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig(({ mode }) => ({
  resolve: {
    alias: {
      "@": new URL("./src", import.meta.url).pathname.replace(
        /^\/(?=[a-z]:)/i,
        "",
      ),
    },
  },
  plugins: [tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api":
        mode === "test" ? "http://127.0.0.1:8011" : "http://127.0.0.1:8000",
    },
  },
}));
