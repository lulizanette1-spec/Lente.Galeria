// Configuração explícita de Vite, sem depender do pacote de conveniência
// @lovable.dev/vite-tanstack-config. Reconstrução manual dos plugins que
// esse pacote empacotava (exceto os específicos do editor visual da
// Lovable, que não fazem sentido fora dele: componentTagger e a detecção
// de sandbox/porta do preview deles).
//
// ATENÇÃO: este arquivo não pôde ser testado com `npm run dev` / `npm run
// build` no ambiente em que foi gerado (sem acesso à internet para rodar
// `npm install`). Rode os dois comandos localmente antes de fazer deploy.
// Se `npm run dev` falhar reclamando de plugin/target do TanStack Start
// ou do Cloudflare, verifique a documentação da versão instalada de
// @tanstack/react-start e @cloudflare/vite-plugin no seu package.json —
// a API de `tanstackStart({ target, server })` já mudou entre versões
// beta desse framework.
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  plugins: [
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tailwindcss(),
    // Cloudflare precisa vir antes do tanstackStart para o plugin
    // reconhecer o alvo "cloudflare-module" corretamente.
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart({
      target: "cloudflare-module",
      // Redireciona o entry point SSR padrão do TanStack Start para
      // src/server.ts (nosso wrapper de erro). wrangler.jsonc "main"
      // sozinho não é suficiente para isso.
      server: { entry: "server" },
    }),
    viteReact(),
  ],
  resolve: {
    // Evita duas cópias de React/TanStack no bundle quando pacotes
    // internos re-exportam essas libs.
    dedupe: ["react", "react-dom", "@tanstack/react-router", "@tanstack/react-start"],
  },
});

