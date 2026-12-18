import { cp } from "node:fs/promises";

await Promise.all([
  cp("public", ".next/standalone/public", { recursive: true }),
  cp(".next/static", ".next/standalone/.next/static", { recursive: true }),
]);
process.env.HOSTNAME = process.env.CHAPTER_BIND_HOST ?? "127.0.0.1";
await import("../.next/standalone/server.js");
