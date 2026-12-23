import { defineEnvVars } from "@sveltejs/kit/env";
import { z } from "zod";


export const variables = defineEnvVars({
  PUBLIC_API_URL: { public: true, schema: z.url().optional(), static: false },
  LOCAL_API_URL: { schema: z.url().optional(), static: false },
  PUBLIC_BASE_URL: { public: true, schema: z.url().optional(), static: false },
  PUBLIC_FILE_URL: { public: true, schema: z.url().optional(), static: false }
});
