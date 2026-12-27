import type { Learned } from "../src/fly-record.ts";
import type { Game } from "../src/game.ts";
import type { AuthorityRecord, SaveRequest } from "../src/save-store.ts";

type Checkpoint = {
  payload: { id: string; learned?: Learned };
  lease: { epoch: number; holder: unknown };
  sequence: number;
};

/** Installed before main.ts. Only the native JSON bridge is replaced. */
export function installCloud() {
  const records = new Map<string, AuthorityRecord>();
  let version = 0;
  const put = (key: string, value: string) => {
    const record = { value, version: String(++version), at: Date.now() };
    records.set(key, record);
    return record;
  };
  const host = {
    replica: sessionStorage.getItem("test.icloud.account") ?? "first", active: false, deactivated: false,
    writes: [] as SaveRequest[],
    changeOnRefresh: false, activeReads: [] as string[],
    hideOnGrant: false, statusAtHide: "",
    seed(id: string) {
      put("Roster:main", JSON.stringify({ v: 1, slots: [id, null, null, null] }));
      put("Fly:" + id, JSON.stringify({
        v: 1, payload: { v: 1, id, born: Date.now(), at: Date.now() },
        lease: { epoch: 0, holder: null, requested: null }, sequence: 0,
      }));
    },
    slots: () => JSON.parse(records.get("Roster:main")!.value).slots as (string | null)[],
    fly: (id: string) => JSON.parse(records.get("Fly:" + id)!.value) as Checkpoint,
    playElsewhere(id: string, learned: Learned) {
      const fly = host.fly(id);
      fly.payload.learned = learned;
      fly.lease.epoch++;
      fly.sequence++;
      put("Fly:" + id, JSON.stringify(fly));
      return fly;
    },
    changeAccount() {
      host.replica = "second";
      sessionStorage.setItem("test.icloud.account", host.replica);
      records.clear();
      host.writes.length = 0;
      window.dispatchEvent(new Event("flies-save-changed"));
    },
  };
  const save = async (text: string) => {
    const request = JSON.parse(text) as SaveRequest;
    if (request.op === "open" || request.op === "refresh") {
      host.active = !!request.active;
      const replica = host.replica;
      if (host.active) host.activeReads.push(`${request.op}:${replica}`);
      // The first account's reply is already in flight when the second account sends its notification.
      if (host.changeOnRefresh && host.active && request.op === "refresh") {
        host.changeOnRefresh = false;
        host.changeAccount();
      }
      return JSON.stringify({ ok: true, enabled: host.active, replica, device: "iPad", documents: {} });
    }
    if (!host.active || !("replica" in request) || request.replica !== host.replica) return JSON.stringify({ ok: false, error: "account" });
    if (request.op === "readAuthority") {
      return JSON.stringify({ ok: true, records: Object.fromEntries(request.keys.map(key => [key, records.get(key) ?? null])) });
    }
    if (request.op === "deactivate") {
      host.active = false;
      host.deactivated = true;
    }
    host.writes.push(request);
    if (request.op !== "compareExchange") return JSON.stringify({ ok: true });
    if (request.changes.some(({ key, version }) => version !== (records.get(key)?.version ?? null))) {
      return JSON.stringify({ ok: false, error: "conflict" });
    }
    const changed = Object.fromEntries(request.changes.map(({ key, value }) => [key, put(key, value)]));
    if (host.hideOnGrant && request.changes.some(({ value }) => JSON.parse(value).lease?.holder)) {
      host.hideOnGrant = false;
      // The browser drains the grant's promise continuations between these
      // two callbacks. No game frame can apply the new fly before pagehide.
      await new Promise<void>(resolve => {
        requestAnimationFrame(() => resolve());
        requestAnimationFrame(() => {
          host.statusAtHide = (globalThis as unknown as { __fly: Game }).__fly.cloudStatus;
          window.dispatchEvent(new PageTransitionEvent("pagehide"));
        });
      });
    }
    return JSON.stringify({ ok: true, records: changed });
  };
  Object.assign(globalThis, { __fliesSave: save, testCloud: host });
  return host;
}
