"use strict";
// 퍼즐 난이도: 미리 보기(countMatchesIfTurned), 막힌 판 구제, 초보 봇 시뮬레이터(util/puzzle_sim.js),
// 그리고 목표 표(Puzzle.TARGETS)가 정해 둔 통과 확률을 내는지.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadGame } = require("./_bootstrap");
const sim = require("../util/puzzle_sim");

const env = loadGame();
const { DaisyGame, Puzzle, MODE_ENDLESS, _store } = env;

test.beforeEach(() => _store.clear());

function fresh() {
  const g = new DaisyGame(100, 200, 0);
  g.init();
  return g;
}

// 모든 잎을 다 자란 color(꽃마다 다르게 줄 수 있다)로 채운다.
function paint(g, colorOf) {
  for (const f of g.getFlowers()) {
    for (let i = 0; i < 6; i++) {
      f.leaf[i]._color = colorOf(f.index, i);
      f.leaf[i]._life = 15;
      f.leaf[i]._goldSnapshot = null;
    }
    f._leaf_count = 6;
  }
}

// ---------------------------------------------------------------- 미리 보기

test("countMatchesIfTurned: 돌리면 맞을 쌍의 수를 세고 판은 바꾸지 않는다 (시계 방향)", () => {
  const g = fresh();
  g.start(MODE_ENDLESS);
  paint(g, (f) => f + 1);                       // 꽃마다 다른 색: 맞는 것 없음
  const flowers = g.getFlowers();
  flowers[0].set_direction(1);
  assert.equal(g.countMatchesIfTurned(0), 0);
  // 꽃 0 의 잎 0 은 꽃 1 의 잎 3 과 맞닿는다. 시계 방향으로 돌리면 잎 5 가 잎 0 자리로 온다.
  flowers[0].leaf[5]._color = flowers[1].leaf[3].color();
  const before = JSON.stringify(flowers.map((f) => f.leaf.map((l) => l.color())));
  assert.equal(g.countMatchesIfTurned(0), 1);
  assert.equal(JSON.stringify(flowers.map((f) => f.leaf.map((l) => l.color()))), before);
  // 실제로 돌리면 그만큼 맞는다.
  const score = g.score();
  g.turnFlower(0);
  assert.ok(g.score() > score);
});

test("countMatchesIfTurned: 반시계 방향 꽃은 뒷자리 잎이 들어온다", () => {
  const g = fresh();
  g.start(MODE_ENDLESS);
  paint(g, (f) => f + 1);
  const flowers = g.getFlowers();
  flowers[0].set_direction(-1);
  flowers[0].leaf[1]._color = flowers[1].leaf[3].color();   // 반시계: 잎 1 이 잎 0 자리로
  assert.equal(g.countMatchesIfTurned(0), 1);
  flowers[0].set_direction(1);                              // 같은 판이라도 시계 방향이면 안 맞는다
  assert.equal(g.countMatchesIfTurned(0), 0);
});

test("countMatchesIfTurned: 실제 회전 결과와 늘 같다 (무작위 판 300개)", () => {
  const saved = Math.random;
  Math.random = sim.mulberry32(42);
  try {
    for (let n = 0; n < 300; n++) {
      const g = fresh();
      g.start(MODE_ENDLESS);
      for (let t = 0; t < 12; t++) g.increaseTick();          // 잎이 다 자라게
      const f = n % g.getFlowers().length;
      const alive = () => g.getFlowers().reduce((a, x) => a + x.leaf.filter((l) => l.isAlive()).length, 0);
      const predicted = g.countMatchesIfTurned(f);
      const before = alive();
      g.turnFlower(f);
      // 맞은 쌍마다 잎 둘이 죽는다. (판이 막혀 새로 깔리는 경우는 맞은 것이 없을 때뿐이라 건너뛴다)
      if (predicted > 0) assert.equal(before - alive(), predicted * 2, "판 " + n);
    }
  } finally {
    Math.random = saved;
  }
});

test("countMatchesIfTurned: 플레이 중이 아니거나 없는 꽃이면 0", () => {
  const g = fresh();
  assert.equal(g.countMatchesIfTurned(0), 0);     // 처음 화면
  g.start(MODE_ENDLESS);
  assert.equal(g.countMatchesIfTurned(99), 0);
});

test("DaisyGame.leavesMatch: 같은 색, 무지개, 황금의 규칙", () => {
  const g = fresh();
  g.start(MODE_ENDLESS);
  paint(g, () => 1);
  const [a, b] = g.getFlowers()[0].leaf;
  assert.equal(DaisyGame.leavesMatch(a, b), true);
  b._color = 2;
  assert.equal(DaisyGame.leavesMatch(a, b), false);
  b._color = 8;                                    // 무지개는 아무 색과
  assert.equal(DaisyGame.leavesMatch(a, b), true);
  a._color = 9;                                    // 황금은 황금·무지개와만
  assert.equal(DaisyGame.leavesMatch(a, b), true);
  b._color = 1;
  assert.equal(DaisyGame.leavesMatch(a, b), false);
  b._color = 9;
  assert.equal(DaisyGame.leavesMatch(a, b), true);
  b._life = 0;                                     // 죽은 잎은 맞지 않는다
  assert.equal(DaisyGame.leavesMatch(a, b), false);
});

// ---------------------------------------------------------------- 막힌 판 구제

test("퍼즐: 빈 자리 없이 겹치는 색이 없는 판은 잎 하나의 색을 바꿔 푼다", () => {
  const g = fresh();
  g.playPuzzleLevel(1);
  paint(g, (f, i) => f * 2 + 1 + (i & 1));        // 꽉 찬 판, 꽃마다 저만의 두 색(한 색 꽃 보너스는 피함)
  g._goldenCooldown = 1e9;
  g._rainbowCooldown = 1e9;
  assert.equal(g._hasMatchablePair(), false);
  g.increaseTick();
  assert.equal(g._hasMatchablePair(), true);
  // 잎 수는 그대로이고, 바뀐 잎은 돌리면 바로 맞는 자리에 있다.
  for (const f of g.getFlowers()) assert.equal(f.leaf_count(), 6);
  for (let t = 0; t < 12; t++) g.increaseTick();  // 새 잎이 자랄 때까지
  const n = g.getFlowers().length;
  let playable = 0;
  for (let f = 0; f < n; f++) playable += g.countMatchesIfTurned(f);
  assert.ok(playable >= 1);
});

test("퍼즐: 겹치는 색이 있는 판은 건드리지 않는다, 끝없는 방식에서는 구제하지 않는다", () => {
  const g = fresh();
  g.playPuzzleLevel(1);
  paint(g, () => 2);
  g.getFlowers()[0].leaf[0]._color = 3;           // 한 색 꽃 보너스가 터지지 않게
  g.getFlowers()[1].leaf[0]._color = 3;
  g.getFlowers()[2].leaf[0]._color = 3;
  g._goldenCooldown = 1e9;
  g._rainbowCooldown = 1e9;
  const snap = () => JSON.stringify(g.getFlowers().map((f) => f.leaf.map((l) => l.color())));
  const before = snap();
  g.increaseTick();
  assert.equal(snap(), before);
  assert.equal(g._recolorMatchableLeaf.call({ _leafMap: [], _flowerArr: [] }), false);
});

// ---------------------------------------------------------------- 시뮬레이터

test("puzzle_sim: 같은 씨앗이면 같은 점수, Math.random 은 되돌려 놓는다", () => {
  const saved = Math.random;
  const a = sim.playOnce(env, 30, sim.BEGINNER, sim.mulberry32(7));
  const b = sim.playOnce(env, 30, sim.BEGINNER, sim.mulberry32(7));
  const c = sim.playOnce(env, 30, sim.BEGINNER, sim.mulberry32(8));
  assert.equal(a, b);
  assert.ok(a > 0);
  assert.notEqual(a, c);
  assert.equal(Math.random, saved);
});

test("puzzle_sim: mulberry32 는 [0, 1) 의 고른 값을 낸다", () => {
  const r = sim.mulberry32(123);
  let sum = 0;
  for (let i = 0; i < 20000; i++) {
    const x = r();
    assert.ok(x >= 0 && x < 1);
    sum += x;
  }
  assert.ok(Math.abs(sum / 20000 - 0.5) < 0.01);
});

test("puzzle_sim: targetFor 와 passRate 는 서로의 역이다", () => {
  const s = Int32Array.from({ length: 100 }, (_, i) => (i + 1) * 10);   // 10, 20, ..., 1000
  assert.equal(sim.targetFor(s, 0.8), 210);       // 아래 20개를 버린 첫 점수
  assert.equal(sim.passRate(s, 210), 0.8);
  assert.equal(sim.passRate(s, 211), 0.79);
  assert.equal(sim.targetFor(s, 0.4), 610);
  assert.equal(sim.passRate(s, 610), 0.4);
  assert.equal(sim.targetFor(s, 1), 9);           // 가장 낮은 점수의 0.9배
  assert.equal(sim.passRate(s, 9), 1);
  assert.equal(sim.passRate(s, 1001), 0);
  // 같은 점수가 몰려 있어도 통과 확률은 목표 이상이다.
  const flat = Int32Array.from([5, 5, 5, 5, 5, 5, 5, 5, 9, 9]);
  assert.ok(sim.passRate(flat, sim.targetFor(flat, 0.6)) >= 0.6);
  assert.deepEqual([1, 25, 26, 50, 51, 75, 76, 100].map(sim.bandOf), [0, 0, 1, 1, 2, 2, 3, 3]);
});

// 목표 표를 만들 때(씨앗 1, 구성마다 1만 판)와 다른 씨앗으로 다시 재서, 구간마다 정해 둔 통과 확률이 나오는지 본다.
// 구성마다 600판이면 표준 오차가 2%p 쯤이라 ±7%p 를 허용한다.
test("난이도: 초보 봇의 통과 확률이 구간마다 100% / 80% / 60% / 40% 다", () => {
  const rates = sim.measure(env, sim.BEGINNER, 600, 2024);
  assert.equal(rates.length, Puzzle.MAX_LEVEL);
  for (let L = 1; L <= 100; L++) {
    const want = sim.BAND_PASS[sim.bandOf(L)];
    const got = rates[L - 1];
    if (want === 1) assert.ok(got >= 0.995, `단계 ${L}: ${got}`);
    else assert.ok(Math.abs(got - want) <= 0.07, `단계 ${L}: 목표 ${want}, 잰 값 ${got}`);
  }
  // 구간이 올라갈수록 어려워진다.
  const mean = (b) => rates.slice(b * 25, b * 25 + 25).reduce((a, x) => a + x, 0) / 25;
  assert.ok(mean(0) > mean(1) && mean(1) > mean(2) && mean(2) > mean(3));
});
