import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";

const directory = "apps/web/e2e";
const suffix = ".e2e.ts";
const suites = globSync(`*${suffix}`, { cwd: directory }).sort().map((file) => file.slice(0, -suffix.length));

// Long suites run on their own. New suites get their own jobs until grouped here.
const groups: Record<string, string> = {
  finger: "controls",
  "ui-entry": "controls",
  why: "controls",
  journal: "notebook",
  photo: "notebook",
  remembers: "notebook",
  home: "places",
  kitchen: "places",
  places: "places",
  weather: "places",
  "fly-book": "roster",
  lessons: "roster",
};

const args = process.argv.slice(2);
if (args[0] === "--matrix") {
  const jobs = new Map<string, string[]>();
  for (const suite of suites) {
    const name = groups[suite] ?? suite;
    const members = jobs.get(name);
    if (members) members.push(suite);
    else jobs.set(name, [suite]);
  }
  console.log(JSON.stringify({ include: [...jobs].map(([name, members]) => ({ name, suites: members.join(" ") })) }));
} else {
  for (const suite of args.length ? args : suites) {
    if (!suites.includes(suite)) throw new Error(`Unknown e2e suite: ${suite}`);
    console.log(`\n· ${suite}`);
    const started = performance.now();
    const result = spawnSync(process.execPath, [`${directory}/${suite}${suffix}`], { stdio: "inherit" });
    console.log(`${suite}: ${((performance.now() - started) / 1_000).toFixed(1)} s`);
    if (result.error) throw result.error;
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  }
}
