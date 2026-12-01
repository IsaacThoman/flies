import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";
import { atlasProfiles } from "../apps/web/e2e/atlas-profiles.ts";

const directory = "apps/web/e2e";
const suffix = ".e2e.ts";
const suites = globSync(`*${suffix}`, { cwd: directory }).sort().map((file) => file.slice(0, -suffix.length));

// Long suites run on their own. New suites get their own jobs until grouped here.
const groups: Record<string, string> = {
  accessibility: "controls",
  "fly-book": "controls",
  lessons: "controls",
  "ui-entry": "controls",
  why: "controls",
  web: "controls",
  build: "layouts",
  "tv-safe": "layouts",
  finger: "pointing",
  pointer: "pointing",
  "day-stamp": "notebook",
  journal: "notebook",
  photo: "notebook",
  remembers: "notebook",
  home: "places",
  places: "places",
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
  const include = [...jobs].flatMap(([name, members]) => {
    // Each atlas profile keeps its own full set of rounds and shares no storage with the others.
    if (name === "atlas-soak") return atlasProfiles.map(({ id }) => ({
      name: `atlas-soak-${id}`, suites: name, atlasProfile: id, timeout: 30,
    }));
    return [{
      name, suites: members.join(" "), atlasProfile: "",
      // Tables has taken 28 minutes including setup on the hosted runner.
      timeout: name === "tables" ? 45 : 30,
    }];
  });
  console.log(JSON.stringify({ include }));
} else {
  for (const suite of args.length ? args : suites) {
    if (!suites.includes(suite)) throw new Error(`Unknown e2e suite: ${suite}`);
    console.log(`\n· ${suite}`);
    const started = performance.now();
    const result = spawnSync(process.execPath, [`${directory}/${suite}${suffix}`], { stdio: "inherit" });
    if (result.error) throw result.error;
    const status = result.status ?? 1;
    console.log(`${suite}: ${((performance.now() - started) / 1_000).toFixed(1)} s (${status === 0 ? "passed" : "failed"})`);
    if (status !== 0) process.exitCode = status;
  }
}
