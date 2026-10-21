import { defineConfig } from "vite";
import { readFileSync } from "fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// O app roda na TV via file://. Lá, <script type="module"> e o atributo
// crossorigin fazem o Chromium tratar os arquivos locais como cross-origin
// e recusar o carregamento. O build sai então como IIFE num <script defer>
// comum, com caminhos relativos (base: "./").
function classicScriptForFileProtocol() {
  return {
    name: "classic-script-for-file-protocol",
    apply: "build",
    enforce: "post",
    transformIndexHtml(html) {
      return html
        .replace(/<script type="module" crossorigin/g, "<script defer")
        .replace(/ crossorigin(?=[\s>])/g, "");
    },
  };
}

export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  esbuild: { jsx: "automatic", jsxImportSource: "preact" },
  plugins: [classicScriptForFileProtocol()],
  build: {
    // webOS 6 (LG A1, 2021) = Chromium 79: sem ?. e ?? (só no 80).
    target: "chrome79",
    cssTarget: "chrome79",
    outDir: "build/app",
    emptyOutDir: true,
    assetsDir: "assets",
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        format: "iife",
        inlineDynamicImports: true,
        entryFileNames: "assets/app.js",
        assetFileNames: "assets/[name][extname]",
      },
    },
  },
  server: { host: true, port: 5173 },
});
