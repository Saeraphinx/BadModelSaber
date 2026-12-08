import adapter from "@sveltejs/adapter-node";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      // Consult https://svelte.dev/docs/kit/integrations
      // for more information about preprocessors
      preprocess: vitePreprocess(),

      // See https://svelte.dev/docs/kit/adapters for more information about adapters.
      adapter: adapter(),
      onwarn: (warning, handler) => {
        if (warning.code === "derived_inert") {
          return; /* shadcn has a few elements that throw this error */
        }
        handler(warning);
      }
    }),

    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/lib/paraglide",
      emitTsDeclarations: true,
      strategy: ["cookie", "preferredLanguage", "baseLocale"]
    })
  ],
  server: {
    warmup: {
      clientFiles: ["./src/lib/scripts/utils/api.ts", "./src/lib/scripts/utils/checkRoles.ts", "./src/lib/scripts/from_backend/DBExtras.ts", "./src/lib/shadcn/utils.ts", "./src/lib/shadcn/components/ui/button/*"]
    }
  },
  preview: { allowedHosts: [`bms.saera.gay`] }
});
