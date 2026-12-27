import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { REGIONS } from "@fly/brain";
import type { BrainCommand, BrainSenses, BrainState } from "@fly/brain";
import type { BrainDriver } from "@fly/contracts";
import { FLY_LENGTH, MOUTH_AHEAD, RHYTHM, Rhythm, SUMMER } from "@fly/body";
import { World } from "@fly/world";
import { Life } from "../src/life.ts";
import { DEFAULT_CONNECTOME_PATH } from "../../../packages/brain/src/node.ts";
import { InProcessBrain, brainData } from "../../../scripts/fuzz/brain.ts";
import { checkBody, places } from "../../../scripts/fuzz/body.ts";
import type { PlaceId } from "../../../scripts/fuzz/body.ts";
import { checkCommand, checkMove, fuzzLife } from "../../../scripts/fuzz/life.ts";

class Commands implements BrainDriver {
  readonly status = "running";
  readonly error = null;
  readonly neurons = 0;
  readonly connections = 0;
  readonly eyes = null;
  readonly regionRates = new Float32Array(REGIONS.length);
  stateAt = 0;
  state: BrainState = { command: { walk: 0, turn: 0, back: 0, escape: 0, wings: 0, groom: 0, feed: 0, sing: 0, lean: 0 }, stats: { simMs: 0, wallMs: 0, spikes: 0, active: 0, rates: {} } };
  tick() { this.stateAt = performance.now(); }
  dispose() {}
}

test("life fuzz accepts backward lean and left turns, and rejects out-of-range commands", () => {
  const command = new Commands().state.command;
  checkCommand({ ...command, lean: -1, turn: -0.5 });
  for (const key of Object.keys(command)) {
    const minimum = key === "turn" || key === "lean" ? -1 : 0;
    for (const value of [minimum - 0.01, 1.01, NaN]) {
      assert.throws(() => checkCommand({ ...command, [key]: value }), new RegExp(key));
    }
  }
});

for (const id of Object.keys(places) as PlaceId[]) {
  for (const mode of ["walking", "airborne", "feeding"] as const) {
    test(`carry to ${id} during ${mode}: on new feet, old food gone`, () => {
      const brain = new Commands();
      const life = new Life(new World(places.picnic), brain);
      const command: Partial<BrainCommand> = mode === "walking" ? { walk: 1 } : mode === "feeding" ? { feed: 1 } : {};
      Object.assign(brain.state.command, command);
      if (mode === "feeding") life.pantry.drop("honey", life.body.position.x, life.body.position.z, life.body.position.y);
      life.step(1 / 60, performance.now());
      if (mode === "airborne") { brain.state.command.escape = 1; life.step(1 / 60, performance.now()); }
      if (mode === "feeding") assert.ok(life.eating);
      else assert.equal(life.body.mode, mode);
      checkMove(life, id);
      assert.equal(life.body.events.hit, 0);
    });
  }
}

const skip = existsSync(DEFAULT_CONNECTOME_PATH) ? false : "run npm run brain:fetch for real-brain fuzz tests";
const data = skip ? null : brainData();
const realBrain = data ? new InProcessBrain(data, 1) : null;
for (const id of Object.keys(places) as PlaceId[]) {
  test(`life fuzz: ${id}, real connectome, eyes shut`, { skip }, () => {
    const brain = realBrain!;
    fuzzLife(id, 1, 2, data!, undefined, brain);
    const life = new Life(new World(places[id]), brain);
    life.pantry.drop("honey", life.body.position.x, life.body.position.z, life.body.position.y);
    for (let i = 0; i < 45; i++) {
      life.step(1 / 30, performance.now());
      checkBody(life.body, life.world);
    }
    assert.ok(life.eaten > 0, "the real brain ate food it tasted");
    assert.ok(brain.regionRates.some(rate => rate > 0));
    brain.dispose();
  });
}

test("eating in the new place starts a new meal even when carried mid-meal", () => {
  const brain = new Commands();
  brain.state.command.feed = 1;
  const life = new Life(new World(places.picnic), brain);
  life.pantry.drop("honey", life.body.position.x, life.body.position.z, life.body.position.y);
  life.step(1 / 60, performance.now());
  assert.equal(life.meals, 1);
  life.move(places.lab);
  life.pantry.drop("honey", life.body.position.x, life.body.position.z, life.body.position.y);
  life.step(1 / 60, performance.now());
  assert.equal(life.meals, 2);
});

function onTable(brain: Commands) {
  return new Life(new World({ floor: { kind: "circle", r: 100 }, solids: [], patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 100 }), brain);
}

test("the first bite comes from the speck at the mouth even when it is at the edge", () => {
  const brain = new Commands();
  const life = onTable(brain);
  const food = life.pantry.drop("sugar", 0, MOUTH_AHEAD * FLY_LENGTH);
  const grains = food.pile!.grains;
  const outer = grains[19];
  life.setDown(outer.dx, outer.dz, 0);
  life.step(1 / 60, performance.now());
  assert.equal(food.amount, 1);
  assert.ok(life.sensed.sweet > 0);
  brain.state.command.feed = 1;
  life.step(1 / 60, performance.now());
  assert.ok(outer.amount < 1 && outer.wet > 0);
  assert.ok(grains.slice(0, 19).every(g => g.amount === 1));
  assert.ok(life.eating && life.sweetBite === food);
});

test("a continuous feeding command can finish twenty crystals in one meal", () => {
  const brain = new Commands();
  brain.state.command.feed = 1;
  const life = onTable(brain);
  const food = life.pantry.drop("sugar", 0, MOUTH_AHEAD * FLY_LENGTH);
  const grains = food.pile!.grains;
  let finished = 0;
  for (let i = 0; i < 360 && food.amount; i++) {
    life.step(1 / 60, performance.now());
    const gone = grains.filter(g => !g.amount).length;
    assert.ok(gone === finished || gone === finished + 1);
    finished = gone;
    assert.ok(Math.abs(life.eaten + food.amount - 1) < 1e-12);
  }
  assert.equal(finished, 20);
  assert.equal(life.pantry.foods.length, 0);
  assert.equal(life.meals, 1);
  assert.ok(life.walked > 1, "the mouth moved across the pile");
});

test("walking through dry sugar nudges the grains without taking a bite", () => {
  for (const hz of [30, 60, 120]) {
    const brain = new Commands();
    brain.state.command.walk = 1;
    const life = onTable(brain);
    const food = life.pantry.drop("laced", 0, 3);
    const [centre, side] = food.pile!.grains;
    const before = Math.abs(side.dx);
    for (let i = 0; i < hz; i++) life.step(1 / hz, performance.now());
    assert.ok(centre.dz > 0.2 && centre.dz < 0.5, `${centre.dz} mm at ${hz} Hz`);
    assert.ok(Math.abs(side.dx) > before, "a grain beside the path moves outwards");
    assert.equal(centre.wet, 0);
    assert.equal(food.amount, 1);
    assert.equal(life.eaten, 0);
  }
});

test("what it eats feeds its hunger, which goes to the brain, and fills its crop", () => {
  const brain = new Commands();
  const life = new Life(new World(places.picnic), brain);
  const start = life.hunger.level;
  life.step(1 / 60, performance.now());
  assert.equal(life.sensed.hunger, start, "the brain is sent the hunger");
  assert.ok(life.hunger.level > start, "it grows hungrier while it doesn't eat");

  brain.state.command.feed = 1;
  life.pantry.drop("sugar", life.body.position.x, life.body.position.z, life.body.position.y);
  const before = life.hunger.level;
  for (let i = 0; i < 60; i++) life.step(1 / 60, performance.now());
  assert.ok(life.eaten > 0);
  assert.ok(life.hunger.level < before - 0.1, `${life.hunger.level} after eating, ${before} before`);
  assert.ok(life.hunger.fullness > 0.1);
  assert.ok(life.sensed.hunger! < before - 0.1, "and the brain is sent the lower hunger");
});

test("it drinks plain water when the brain feeds there, which quenches its thirst and not its hunger", () => {
  const brain = new Commands();
  const life = new Life(new World(places.picnic), brain);
  const start = life.thirst.level;
  life.step(1 / 60, performance.now());
  assert.equal(life.sensed.thirst, start, "the brain is sent the thirst");
  assert.ok(life.thirst.level > start, "it grows thirstier while it doesn't drink");

  const water = life.pantry.drop("water", life.body.position.x, life.body.position.z, life.body.position.y);
  const thirsty = life.thirst.level;
  for (let i = 0; i < 30; i++) life.step(1 / 60, performance.now());
  assert.equal(water.amount, 1, "without the brain's feed, it only tastes it");
  assert.equal(life.sensed.water, 1);

  brain.state.command.feed = 1;
  const hunger = life.hunger.level;
  for (let i = 0; i < 60; i++) life.step(1 / 60, performance.now());
  assert.ok(life.eating && life.activity === "feeding");
  assert.ok(water.amount < 0.8, `${water.amount} left`);
  assert.ok(life.thirst.level < thirsty - 0.15, `${life.thirst.level} after drinking, ${thirsty} before`);
  assert.ok(life.hunger.level >= hunger, "water feeds nothing");
  assert.equal(life.hunger.fullness, 0);
});

test("with a rhythm it tells the brain the clock and its sleep, and is asleep after five minutes still", () => {
  const brain = new Commands();
  const life = new Life(new World(places.picnic), brain);
  life.step(1 / 30, performance.now());
  assert.equal(life.sensed.clockSleep, undefined, "no rhythm, no internal state: the brain as it was");
  life.rhythm = new Rhythm(1, SUMMER, 0.4);
  for (let t = 0; t < RHYTHM.still - 1; t += 0.5) life.step(0.5, performance.now());
  assert.equal(life.activity, "resting");
  const last: BrainSenses = life.sensed;
  assert.equal(last.clockSleep, 1);
  assert.ok(Math.abs(last.sleepPressure! - 0.4) < 0.01, "awake so far, building slowly");
  assert.ok(last.sleepDepth! > 0.5);
  for (let t = 0; t < 2; t += 0.5) life.step(0.5, performance.now());
  assert.equal(life.activity, "sleeping");
  // The brain's walking ends it: the body only watches.
  brain.state.command.walk = 1;
  for (let k = 0; k < 10; k++) life.step(1 / 30, performance.now());
  assert.equal(life.activity, "walking");
  assert.equal(life.rhythm.depth, 0);
  assert.equal(life.rhythm.bouts, 1);
});

test("the brain is told the air's temperature at its antennae only when the fly feels it, which the game leaves off", () => {
  let told: BrainSenses | null = null;
  const brain = new (class extends Commands {
    override tick(_dt?: number, senses?: BrainSenses) { told = { ...senses! }; }
  })();
  const world = new World(places.picnic);
  const life = new Life(world, brain);
  life.step(1 / 60, performance.now());
  assert.equal(told!.temperatureLeft, undefined);
  assert.equal(told!.temperatureRight, undefined);
  assert.equal(life.senses.senses.temperatureLeft, 25, "the body still feels it");
  life.feelsTemperature = true;
  world.temperature.ambient = 31;
  life.step(1 / 60, performance.now());
  assert.equal(told!.temperatureLeft, 31);
  assert.equal(told!.temperatureRight, 31);
  life.feelsTemperature = false;
  life.step(1 / 60, performance.now());
  assert.equal(told!.temperatureLeft, undefined);
});

test("replacing a fly starts a new clock, activity history and sensory sample", () => {
  const life = new Life(new World(places.picnic), new Commands());
  Object.assign(life, { time: 93, walked: 84, eaten: 2, meals: 3, takeOffs: 4, flown: 1, groomed: 7, walkedStep: 2, walkedOnto: 6 });
  Object.assign(life.sensed, { sweet: 1, wind: 0.5, touch: 4, loomLeft: 80 });
  life.restart(new Commands());
  const fresh = new Life(new World(places.picnic), new Commands());
  for (const key of ["time", "walked", "eaten", "meals", "takeOffs", "flown", "groomed", "walkedStep", "walkedOnto"] as const) {
    assert.equal(life[key], fresh[key], key);
  }
  assert.deepEqual(life.sensed, fresh.sensed);
  assert.equal(life.activity, "waiting");
});
