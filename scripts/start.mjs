/**
 * `npm start` — runs the production (standalone) server with its data in THIS project folder.
 *
 * .next/standalone/server.js switches its working folder to .next/standalone, so without this
 * relative paths would point inside the build: uploads would land in .next/standalone/uploads and
 * the database would be looked for in .next/standalone/db — both wiped by the next `npm run build`.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import nextEnv from "@next/env";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = path.join(root, ".next", "standalone", "server.js");
if (!existsSync(server)) {
  console.error("No production build found. Run `npm run build` first.");
  process.exit(1);
}

nextEnv.loadEnvConfig(root, false, { info: () => {}, error: console.error }); // .env etc. from the project folder

// A relative SQLite path is relative to prisma/schema.prisma — make it absolute.
const url = process.env.DATABASE_URL || "";
if (url.startsWith("file:")) {
  const file = url.slice("file:".length);
  if (!path.isAbsolute(file)) {
    process.env.DATABASE_URL = "file:" + path.resolve(root, "prisma", file).split(path.sep).join("/");
  }
}
process.env.UPLOAD_DIR = path.resolve(root, process.env.UPLOAD_DIR || "uploads");

console.log(`Database: ${process.env.DATABASE_URL}`);
console.log(`Uploads:  ${process.env.UPLOAD_DIR}`);
await import(pathToFileURL(server).href);
