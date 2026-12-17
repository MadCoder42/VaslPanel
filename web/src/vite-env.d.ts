/// <reference types="vite/client" />

// Ambient stubs for Cloudflare Worker types referenced in shared Env interface
// so the browser tsconfig does not clash with @cloudflare/workers-types globals.
declare global {
  interface KVNamespace {}
  interface Fetcher {}
}

export {};
