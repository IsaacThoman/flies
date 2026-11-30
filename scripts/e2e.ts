import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";

const directory = "apps/web/e2e";
const suffix = ".e2e.ts";
const suites = globSync(`*${suffix}`, { cwd: directory }).sort().map((file) => file.slice(0, -suffix.length));

// Long suites run on their own. New suites get their own jobs until grouped here.
const groups = [
  { name: "controls", suites: ["finger", "ui-entry", "why"] },
  { name: "notebook", suites: ["journal", "photo", "remembers"] },
  { name: "places", suites: ["home", "kitchen", "places", "weather"] },
  { name: "roster", suites: ["fly-book", "lessons"] },
];

const args = process.argv.slice(2);
if (args[0] === "--matrix") {
  const grouped = new Set(groups.flatMap((group) => group.suites));
  const include = [
    ...groups,
    ...suites.filter((suite) => !grouped.has(suite)).map((suite) => ({ name: suite, suites: [suite] })),
  ];
  console.log(JSON.stringify({ include: include.map(({ name, suites }) => ({ name, suites: suites.join(" ") })) }));
} else {
  for (const suite of args.length ? args : suites) {
    if (!suites.includes(suite)) throw new Error(`Unknown e2e suite: ${suite}`);
    console.log(`\n· ${suite}`);
    const started = performance.now();
    const result = spawnSync(process.execPath, [`${directory}/${suite}${suffix}`], { stdio: "inherit" });
    console.log(`${suite}: ${((performance.now() - started) / 1_000).toFixed(1)} s`);
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      break;
    }
  }
}
