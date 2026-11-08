import createClient from "openapi-fetch";
import type { components, paths } from "./schema";

export type { paths, components };
export type Schemas = components["schemas"];

export type ApiClientOptions = {
  /** Base URL of the API, e.g. "/api" behind a rewrite or "https://api.example.com/api". */
  baseUrl: string;
  /** Extra headers per request (branch, XSRF token…). */
  headers?: () => Record<string, string>;
};

export function createApiClient({ baseUrl, headers }: ApiClientOptions) {
  const client = createClient<paths>({ baseUrl, credentials: "include" });
  client.use({
    onRequest({ request }) {
      request.headers.set("Accept", "application/json");
      for (const [key, value] of Object.entries(headers?.() ?? {})) request.headers.set(key, value);
      return request;
    },
  });
  return client;
}
