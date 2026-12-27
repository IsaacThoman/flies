import assert from "node:assert/strict";
import { test } from "node:test";
import type { FlyPose } from "@fly/contracts";
import { transformPoint } from "../src/affine.ts";
import { ANTENNA, FOOT_CLEARANCE, J, LEGS, LEG_SEGMENTS, PIVOT, PROBOSCIS, WING_COPIES, legPair } from "../src/anatomy.ts";
import { FlyRig } from "../src/rig.ts";
import { pose } from "./helpers.ts";

const DT = 1 / 60;
const head = J.head * 12, antenna = J.antenna * 12, rightWing = WING_COPIES * 12;
const rest = pose();

function advance(rig: FlyRig, p: FlyPose, frames: number) {
  for (let f = 0; f < frames; f++) rig.update(p, DT);
}

function claw(rig: FlyRig, leg: number) {
  const point = new Float64Array(3);
  transformPoint(rig.joints, (J.leg + leg * LEG_SEGMENTS + 4) * 12, LEGS[legPair(leg)].tarsus, 0, 0, point, 0);
  return point;
}

test("zero cues match omitted cues, and gusts brace the body without disturbing support", () => {
  const neutral = new FlyRig(), explicit = new FlyRig();
  advance(neutral, rest, 12);
  advance(explicit, pose({ windLeft: 0, windAhead: 0, touchBack: 0, touchRear: 0, touchHeadYaw: 0, touchHeadPitch: 0,
    odorLeft: 0, odorRight: 0, bitter: 0, flightSpeed: 0 }), 12);
  assert.deepEqual(explicit.joints, neutral.joints);
  assert.deepEqual(explicit.wings, neutral.wings);

  for (const sign of [1, -1]) {
    const side = new FlyRig(), along = new FlyRig();
    advance(side, pose({ windLeft: sign }), 12);
    advance(along, pose({ windAhead: sign }), 12);
    assert.ok(side.joints[7] < neutral.joints[7] - 0.014);
    assert.ok(side.joints[1] * sign < -0.03 && along.joints[9] * sign < -0.025, "leans into the flow");
    for (const o of [antenna, antenna + 12]) {
      // Compare the funiculus to its hinge so the lean cannot count as bending.
      const x = ANTENNA.centre[0] * (o === antenna ? 1 : -1);
      const centre = (rig: FlyRig, row: number) => {
        const j = rig.joints, k = o + row;
        return j[k] * x + j[k + 1] * ANTENNA.centre[1] + j[k + 2] * ANTENNA.centre[2];
      };
      assert.ok((centre(side, 0) - centre(neutral, 0)) * sign > 0.004);
      assert.ok((centre(along, 8) - centre(neutral, 8)) * sign > 0.004);
    }
    assert.ok((side.wings[4] + side.wings[rightWing + 4]) / 2 > neutral.wings[4] + 0.015);
    for (let leg = 0; leg < 6; leg++) {
      const a = claw(side, leg), b = claw(neutral, leg);
      assert.ok(Math.hypot(a[0] - b[0], a[1] - FOOT_CLEARANCE, a[2] - b[2]) < 1e-6);
    }
  }
});

test("eye pressure turns away, the notum dips and the abdomen yields and springs back", () => {
  const loaded = new FlyRig(), neutral = new FlyRig();
  const press = pose({ touchHeadYaw: 1, touchHeadPitch: 1, touchBack: 1, touchRear: 1 });
  loaded.update(press, DT);
  const first = loaded.joints[head + 2];
  advance(loaded, press, 9);
  advance(neutral, rest, 10);
  const yaw = Math.asin(loaded.joints[head + 2]);
  assert.ok(yaw < -0.052 && yaw > -0.105 && first < 0 && first > yaw);
  assert.ok(loaded.joints[head + 6] < -0.04);
  assert.ok(loaded.joints[7] < neutral.joints[7] - 0.019);
  assert.ok(loaded.joints[J.abdomen * 12 + 9] < neutral.joints[J.abdomen * 12 + 9] - 0.05);
  advance(loaded, rest, 14);
  advance(neutral, rest, 14);
  assert.ok(Math.abs(loaded.joints[head + 2]) < 0.001);
  assert.ok(Math.abs(loaded.joints[7] - neutral.joints[7]) < 0.0001);
  advance(loaded, pose({ touchHeadYaw: -1 }), 4);
  assert.ok(loaded.joints[head + 2] > 0.06);
});

test("a bitter withdrawal folds quickly and wipes each pad twice without popping or repeating", () => {
  const rig = new FlyRig(), mouth = new Float64Array(3);
  advance(rig, pose({ feed: 1, bitter: 1 }), 100);
  rig.anchorLocal("mouth", mouth);
  assert.ok(Math.abs(mouth[1]) < 1e-5, "bitter never vetoes a feeding command");
  const previous = rig.joints.slice(), pad = new Float64Array(3);
  const strokes = [0, 0], touching = [false, false];
  let worst = 0;
  for (let i = 1; i <= 90; i++) {
    rig.update(pose({ bitter: 1 }), DT);
    const j = rig.joints;
    rig.anchorLocal("mouth", mouth);
    if (i === 6) assert.ok(mouth[1] > 0.17, "mouth has folded within 100 ms");
    for (let leg = 0; leg < 2; leg++) {
      const foot = claw(rig, leg);
      transformPoint(j, J.labellum * 12, PROBOSCIS.labellum / 2, PROBOSCIS.padDepth, leg ? -0.013 : 0.013, pad, 0);
      const contact = Math.hypot(foot[0] - pad[0], foot[1] - pad[1], foot[2] - pad[2]) < 0.01;
      if (contact && !touching[leg]) strokes[leg]++;
      touching[leg] = contact;
      if (i >= 38 && !rig.gait.swinging[leg]) assert.ok(Math.abs(foot[1] - FOOT_CLEARANCE) < 1e-6);
    }
    // Later idle steps have their own, faster swing.
    if (i > 40) continue;
    for (let o = 0; o < j.length; o += 12) {
      worst = Math.max(worst, Math.hypot(j[o + 3] - previous[o + 3], j[o + 7] - previous[o + 7], j[o + 11] - previous[o + 11]));
    }
    previous.set(j);
  }
  assert.deepEqual(strokes, [2, 2]);
  assert.ok(worst < 0.08, `largest move ${worst}`);
});

test("foot taste can start a wipe at rest, but cannot displace walking, flight or grooming", () => {
  const rig = new FlyRig();
  advance(rig, pose({ bitter: 0.16 }), 15);
  assert.ok(claw(rig, 0)[1] > 0.18);
  for (const action of [{ speed: 3 }, { airborne: true, wings: 1 }, { groom: 1 }, { sleep: 1 }]) {
    const a = new FlyRig(), b = new FlyRig();
    advance(a, pose({ ...action, bitter: 1 }), 20);
    advance(b, pose(action), 20);
    assert.deepEqual(a.joints, b.joints);
  }
});

test("odor biases both antennae to the stronger side without turning the head", () => {
  const left = new FlyRig(), right = new FlyRig();
  advance(left, pose({ odorLeft: 1 }), 4);
  advance(right, pose({ odorRight: 1 }), 4);
  for (const o of [antenna, antenna + 12]) {
    assert.ok(left.joints[o + 2] > 0.1 && right.joints[o + 2] < -0.1);
    assert.ok(left.joints[o + 6] > 0.08 && right.joints[o + 6] > 0.08);
  }
  assert.equal(left.joints[head + 2], 0);
  assert.equal(right.joints[head + 2], 0);
});

test("waking perks the antennae, lifts the thorax and rustles the wings until activity resumes", () => {
  const rig = new FlyRig();
  advance(rig, pose({ sleep: 1 }), 480);
  const folded = rig.wings[0];
  advance(rig, rest, 7);
  assert.ok(rig.joints[antenna + 6] > rig.joints[head + 6] + 0.08);
  advance(rig, rest, 20);
  assert.ok(rig.joints[7] > PIVOT.thorax[1] + 0.008);
  assert.ok(rig.wings[0] > folded + 0.04);
  rig.update(pose({ feed: 1 }), DT);
  assert.ok(Math.abs(rig.wings[0] - folded) < 0.001);
  advance(rig, rest, 60);
  assert.ok(rig.joints[7] < PIVOT.thorax[1] + 0.006);
});

test("the head stabilizes during flight and a fast touchdown pitches forward before the second wing tucks", () => {
  const rig = new FlyRig(), slow = new FlyRig();
  advance(rig, pose({ airborne: true, pitch: 0.5, roll: 0.55, wings: 1 }), 90);
  assert.ok(Math.abs(rig.joints[head + 6]) < Math.abs(rig.joints[6]) - 0.05);
  assert.ok(Math.abs(rig.joints[head + 4]) < Math.abs(rig.joints[4]) - 0.15);
  advance(rig, pose({ airborne: true, wings: 1, flightSpeed: 300 }), 90);
  advance(slow, pose({ airborne: true, wings: 1 }), 180);
  advance(rig, rest, 4);
  advance(slow, rest, 4);
  assert.ok(rig.joints[6] < slow.joints[6] - 0.045);
  assert.ok(rig.joints[7] < PIVOT.thorax[1] - 0.01);
  advance(rig, rest, 5);
  assert.ok(-rig.wings[rightWing] > rig.wings[0] + 0.25);
  assert.ok(Math.abs(claw(rig, 0)[1] - FOOT_CLEARANCE) < 1e-6);
  advance(rig, rest, 55);
  assert.ok(Math.abs(rig.joints[6]) < 0.001);
  assert.ok(Math.abs(rig.wings[0] + rig.wings[rightWing]) < 0.001);
});

test("abdominal pumping pauses at rest, quickens after feeding and slows in sleep", () => {
  const rig = new FlyRig();
  function pumping(p: FlyPose, frames: number) {
    let low = Infinity, high = -Infinity, still = 0, falling = 0, previous = 0;
    for (let i = 0; i < frames; i++) {
      rig.update(p, DT);
      const bend = rig.joints[J.abdomen * 12 + 9];
      low = Math.min(low, bend);
      high = Math.max(high, bend);
      if (Math.abs(bend) < 1e-6) still++;
      if (bend < 0 && previous >= 0) falling++;
      previous = bend;
    }
    return { span: high - low, still, falling };
  }
  const calm = pumping(rest, 360);
  assert.ok(calm.still >= 30);
  advance(rig, pose({ feed: 1 }), 90);
  advance(rig, rest, 60);
  const recovery = pumping(rest, 180);
  assert.ok(recovery.span > 1.5 * calm.span && recovery.falling >= 3 && !recovery.still);
  advance(rig, rest, 300);
  const rested = pumping(rest, 360);
  assert.ok(rested.span < recovery.span * 0.7 && rested.still > 0);
  const sleeping = pose({ sleep: 1 });
  advance(rig, sleeping, 900);
  assert.ok(pumping(sleeping, 360).span < calm.span * 0.4);
});
