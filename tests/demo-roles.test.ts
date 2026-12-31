// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInitialDemoState, INITIAL_DEMO_USERS } from "../src/demo/seed";
import { canDecide, DEMO_ROLES, restoreDemoState, visibleTo } from "../src/demo/store";
import { defaultCapabilities } from "../src/shared/capabilities";

test("デモは申請者として始まる", () => {
  assert.equal(INITIAL_DEMO_USERS.find((user) => user.id === createInitialDemoState().actorId)?.role, "developer");
  const saved = JSON.stringify({ ...createInitialDemoState(), actorId: INITIAL_DEMO_USERS[1].id });
  assert.equal(restoreDemoState(saved, null)?.actorId, INITIAL_DEMO_USERS[0].id);
  assert.equal(restoreDemoState(saved, INITIAL_DEMO_USERS[2].id)?.actorId, INITIAL_DEMO_USERS[2].id);
});

test("デモでロールを替えると、見える行と承認できる申請が変わる", () => {
  const state = createInitialDemoState();
  const counts = Object.fromEntries(
    INITIAL_DEMO_USERS.map((user) => {
      const actor = { ...user, capabilities: defaultCapabilities(DEMO_ROLES, user.roles) };
      const { applications, tickets, notes, qualifications } = visibleTo(actor, state);
      assert.equal(qualifications.length, user.role === "developer" || user.role === "legal" ? state.qualifications.filter((item) => item.userId === user.id).length : state.qualifications.length, user.role);
      return [user.role, [applications.length, applications.filter((item) => canDecide(actor, item)).length > 0, tickets.length, notes.length]];
    }),
  );
  const [all, tickets] = [state.applications.length, state.tickets.length];
  assert.deepEqual(counts, {
    developer: [state.applications.filter((item) => item.applicantId === INITIAL_DEMO_USERS[0].id).length, false, tickets, 1],
    manager: [all, true, 0, 0],
    ospo: [all, true, tickets, 1],
    legal: [all, true, 0, 0],
    admin: [all, true, tickets, 1],
  });
});
