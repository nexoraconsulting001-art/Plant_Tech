// Keeps docs/TEST-CATALOGUE.md and the screen tests in step: every screen-test ID in the catalogue (section 1) has a
// test whose name starts with it, and every test has a row. Exits 1 and names the gaps otherwise.
//   node e2e/check-catalogue.mjs
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const doc = readFileSync(join(here, "..", "docs", "TEST-CATALOGUE.md"), "utf8");
const section = doc.split(/^## 1\. /m)[1]?.split(/^## 2\. /m)[0] ?? "";
const ID = /^[A-Z]+-\d{2}$/;
const listed = new Set(
  section.split("\n").map((l) => l.split("|")[1]?.trim()).filter((id) => id && ID.test(id)),
);

const tested = new Map();
const dir = join(here, "tests");
for (const f of readdirSync(dir).filter((n) => n.endsWith(".spec.ts"))) {
  for (const m of readFileSync(join(dir, f), "utf8").matchAll(/\btest\(\s*["'`]([A-Z]+-\d{2})\s/g)) {
    if (tested.has(m[1])) {
      console.error(`${m[1]} is used by two tests (${tested.get(m[1])} and ${f})`);
      process.exitCode = 1;
    }
    tested.set(m[1], f);
  }
}

const noTest = [...listed].filter((id) => !tested.has(id));
const noRow = [...tested.keys()].filter((id) => !listed.has(id));
if (noTest.length) console.error(`In the catalogue but no test: ${noTest.join(", ")}`);
if (noRow.length) console.error(`A test but no catalogue row: ${noRow.join(", ")}`);
if (noTest.length || noRow.length) process.exitCode = 1;
else console.log(`Test catalogue OK: ${listed.size} screen tests, each with its test.`);
