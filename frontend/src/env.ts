import { defineEnvVars } from "@sveltejs/kit/env";

// @migration-task Review dynamic environment variables. They accept missing values (`undefined`), add stricter validation where a value is required.
export const variables = defineEnvVars({
  PUBLIC_API_URL: { public: true, schema: (input) => input },
  LOCAL_API_URL: { schema: (input) => input },
  PUBLIC_BASE_URL: { public: true, schema: (input) => input },
  PUBLIC_FILE_URL: { public: true, schema: (input) => input }
});
