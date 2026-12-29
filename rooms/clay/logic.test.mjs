import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, SPOT, STEPS, blocked, route } from './src/logic.js';
const run = (g, secs, input) => { const ev = []; for (let i = 0; i < secs * 60; i++) { g.step(1 / 60, input); ev.push(...g.drain().filter((e) => e.type === 'arrive')); } return ev; };
test('every station can be stood at', () => { for (const k of STEPS) assert.equal(blocked(...SPOT[k]), false, k); });
test('the robot walks by itself from every station to every other, never through furniture', () => {
  for (const a of STEPS) for (const b of STEPS) if (a !== b) {
    const g = new Game(); g.stand(a); g.goTo(b); let t = 0, ev = [];
    while (t < 8 && !ev.length) { g.step(1 / 60); t += 1 / 60; assert.equal(blocked(g.x, g.z, 0.25), false, `${a} to ${b}`); ev = g.drain().filter((e) => e.type === 'arrive'); }
    assert.deepEqual(ev, [{ type: 'arrive', station: b }]); assert.ok(t < 3.5, `${a} to ${b} took ${t}`);
    assert.ok(Math.hypot(g.x - SPOT[b][0], g.z - SPOT[b][1]) < 0.4);
  }
});
test('steering cancels a walk to a station', () => { const g = new Game(); g.goTo('data'); run(g, 0.3); assert.deepEqual(run(g, 2, { mx: 1, mz: 0 }), []); assert.equal(g.path, null); });
test('a route ends where it was sent', () => { const p = route([-1.2, 3], SPOT.method).at(-1); assert.ok(Math.hypot(p[0] - SPOT.method[0], p[1] - SPOT.method[1]) < 0.2); });
