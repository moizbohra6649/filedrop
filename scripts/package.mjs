/**
 * `npm run package` — makes filedrop-deploy.tar.gz with only the source code, ready to upload to a server.
 * Never included: .env (secrets), db/ (database), uploads/ (files), node_modules/, .next/.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = "filedrop-deploy.tar.gz";

// What goes into the package (an allow-list, so new private files can never slip in)
const INCLUDE = [
  "src",
  "public",
  "prisma",
  "scripts",
  "deploy",
  "package.json",
  "package-lock.json",
  "next.config.ts",
  "next-env.d.ts",
  "tsconfig.json",
  "postcss.config.mjs",
  "tailwind.config.ts",
  "components.json",
  "eslint.config.mjs",
  ".env.example",
  "README.md",
  "DEPLOY.md",
  "DEPLOY-HESTIA.md",
  "AGENTS.md",
];

// Server files must have Linux line endings, or bash fails with "$'\r': command not found".
const LINUX_FILES = /\.(sh|tpl|stpl)$/;
for (const name of readdirSync(path.join(root, "deploy"), { recursive: true })) {
  const file = path.join(root, "deploy", name);
  if (!LINUX_FILES.test(name) || !statSync(file).isFile()) continue;
  const text = readFileSync(file, "utf8");
  if (text.includes("\r")) {
    writeFileSync(file, text.replace(/\r\n?/g, "\n"));
    console.log(`fixed Windows line endings in deploy/${name}`);
  }
}

const entries = INCLUDE.filter((e) => existsSync(path.join(root, e)));
const res = spawnSync("tar", ["-czf", OUT, ...entries], { cwd: root, stdio: "inherit" });
if (res.status !== 0) {
  console.error("Could not create the package (is `tar` available?).");
  process.exit(1);
}
const mb = (statSync(path.join(root, OUT)).size / 1024 / 1024).toFixed(1);
console.log(`\nCreated ${OUT} (${mb} MB). Upload it to the server — see DEPLOY.md.`);
