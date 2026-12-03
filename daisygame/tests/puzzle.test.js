"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./_bootstrap");

const { Puzzle, PuzzleProgress, _store } = loadCore();

test.beforeEach(() => _store.clear());

// ---------- levelConfig ----------

test("Puzzle.levelConfig: level 1 has 3 flowers, 4 colors, 60s", () => {
  const c = Puzzle.levelConfig(1);
  assert.equal(c.level, 1);
  assert.equal(c.flowers, 3);
  assert.equal(c.colors, 4);
  assert.equal(c.timeSeconds, 60);
  assert.equal(c.target, Puzzle.TARGETS[0]);
});

test("Puzzle.levelConfig: level 100 has 7 flowers, 7 colors, 60s", () => {
  const c = Puzzle.levelConfig(100);
  assert.equal(c.level, 100);
  assert.equal(c.flowers, 7);
  assert.equal(c.colors, 7);
  assert.equal(c.timeSeconds, 60);
  assert.equal(c.target, Puzzle.TARGETS[99]);
});

// 목표는 초보 봇의 통과 확률에 맞춘 표(Puzzle.TARGETS)에서 나온다. 표의 값 자체는 시뮬레이터가 정하므로
// 여기서는 꼴만 본다: 100칸, 양의 정수, 단계가 오르면 내려가지 않음, 난이도 구간이 바뀔 때는 오름.
test("Puzzle.TARGETS: 100 positive integers, never decreasing, stepping up at each difficulty band", () => {
  const T = Puzzle.TARGETS;
  assert.equal(T.length, Puzzle.MAX_LEVEL);
  for (let i = 0; i < T.length; i++) {
    assert.ok(Number.isInteger(T[i]) && T[i] > 0, `level ${i + 1}`);
    if (i > 0) assert.ok(T[i] >= T[i - 1], `level ${i + 1} target dropped`);
    assert.equal(Puzzle.levelConfig(i + 1).target, T[i]);
  }
  for (const first of [26, 51, 76]) {
    assert.ok(T[first - 1] > T[first - 2], `band starting at ${first}`);
  }
  // 판 구성이 같은 단계는 같은 구간 안에서 목표도 같다(같은 분포의 같은 분위수).
  const seen = new Map();
  for (let L = 1; L <= 100; L++) {
    const c = Puzzle.levelConfig(L);
    const key = [c.flowers, c.colors, c.timeSeconds, Math.floor((L - 1) / 25)].join("/");
    if (seen.has(key)) assert.equal(c.target, seen.get(key), `level ${L}`);
    seen.set(key, c.target);
  }
});

test("Puzzle.levelConfig: time limit is flat 60 seconds across all levels", () => {
  for (const lv of [1, 25, 50, 75, 99, 100]) {
    assert.equal(Puzzle.levelConfig(lv).timeSeconds, 60, `level ${lv}`);
  }
});

test("Puzzle.levelConfig: flower count steps up every 20 levels, from 3 to 7", () => {
  assert.equal(Puzzle.levelConfig(1).flowers, 3);
  assert.equal(Puzzle.levelConfig(20).flowers, 3);
  assert.equal(Puzzle.levelConfig(21).flowers, 4);
  assert.equal(Puzzle.levelConfig(40).flowers, 4);
  assert.equal(Puzzle.levelConfig(41).flowers, 5);
  assert.equal(Puzzle.levelConfig(61).flowers, 6);
  assert.equal(Puzzle.levelConfig(80).flowers, 6);
  assert.equal(Puzzle.levelConfig(81).flowers, 7);
  assert.equal(Puzzle.levelConfig(100).flowers, 7);
});

test("Puzzle.levelConfig: color count steps up with each 25-level difficulty band", () => {
  assert.equal(Puzzle.levelConfig(1).colors, 4);
  assert.equal(Puzzle.levelConfig(25).colors, 4);
  assert.equal(Puzzle.levelConfig(26).colors, 5);
  assert.equal(Puzzle.levelConfig(50).colors, 5);
  assert.equal(Puzzle.levelConfig(51).colors, 6);
  assert.equal(Puzzle.levelConfig(75).colors, 6);
  assert.equal(Puzzle.levelConfig(76).colors, 7);
  assert.equal(Puzzle.levelConfig(100).colors, 7);
});

test("Puzzle.levelConfig: out-of-range levels are clamped to [1, 100]", () => {
  assert.equal(Puzzle.levelConfig(0).level, 1);
  assert.equal(Puzzle.levelConfig(-99).level, 1);
  assert.equal(Puzzle.levelConfig(101).level, 100);
  assert.equal(Puzzle.levelConfig(99999).level, 100);
});

// ---------- starRating ----------

test("Puzzle.starRating: below target = 0 stars (failed)", () => {
  assert.equal(Puzzle.starRating(49, 50), 0);
  assert.equal(Puzzle.starRating(0, 50), 0);
});

test("Puzzle.starRating: at target = 1 star", () => {
  assert.equal(Puzzle.starRating(50, 50), 1);
  assert.equal(Puzzle.starRating(74, 50), 1);
});

test("Puzzle.starRating: at 1.5x target = 2 stars", () => {
  assert.equal(Puzzle.starRating(75, 50), 2);
  assert.equal(Puzzle.starRating(99, 50), 2);
});

test("Puzzle.starRating: at 2x target = 3 stars", () => {
  assert.equal(Puzzle.starRating(100, 50), 3);
  assert.equal(Puzzle.starRating(9999, 50), 3);
});

// ---------- PuzzleProgress ----------

test("PuzzleProgress: fresh state starts with only level 1 unlocked", () => {
  const p = new PuzzleProgress();
  assert.equal(p.unlocked(), 1);
  assert.equal(p.bestScore(1), 0);
  assert.equal(p.isUnlocked(1), true);
  assert.equal(p.isUnlocked(2), false);
});

test("PuzzleProgress: clearing a level unlocks the next", () => {
  const p = new PuzzleProgress();
  p.recordResult(1, 60); // above the L1 target, cleared
  assert.equal(p.unlocked(), 2);
  assert.equal(p.bestScore(1), 60);
  assert.equal(p.isUnlocked(2), true);
});

test("PuzzleProgress: failing a level keeps it locked but records best", () => {
  const p = new PuzzleProgress();
  p.recordResult(1, 30); // below target
  assert.equal(p.unlocked(), 1);
  assert.equal(p.bestScore(1), 30);
});

test("PuzzleProgress: best score only improves", () => {
  const p = new PuzzleProgress();
  p.recordResult(1, 80);
  p.recordResult(1, 60);
  assert.equal(p.bestScore(1), 80);
  p.recordResult(1, 200);
  assert.equal(p.bestScore(1), 200);
});

test("PuzzleProgress: persistence across instances", () => {
  const a = new PuzzleProgress();
  a.recordResult(1, 80);
  a.recordResult(2, 110); // L2 target 85, cleared
  const b = new PuzzleProgress();
  assert.equal(b.unlocked(), 3);
  assert.equal(b.bestScore(1), 80);
  assert.equal(b.bestScore(2), 110);
});

test("PuzzleProgress: corrupted storage falls back to fresh state", () => {
  _store.set("DaisyPuzzle", "{not json");
  const p = new PuzzleProgress();
  assert.equal(p.unlocked(), 1);
  assert.equal(p.bestScore(1), 0);
});

test("PuzzleProgress: unlocking caps at MAX_LEVEL", () => {
  const p = new PuzzleProgress();
  p._unlocked = 100; // simulate having reached the final level
  p.recordResult(100, 99999);
  assert.equal(p.unlocked(), 100); // not 101
});

test("PuzzleProgress: clearing a non-current-frontier level does not regress unlocked", () => {
  const p = new PuzzleProgress();
  p.recordResult(1, 80); // unlock 2
  assert.equal(p.unlocked(), 2);
  p.recordResult(1, 90); // re-clear L1, no regression
  assert.equal(p.unlocked(), 2);
});

test("PuzzleProgress: stars(level) reflects best vs target", () => {
  const p = new PuzzleProgress();
  const t = Puzzle.levelConfig(1).target;
  assert.equal(p.stars(1), 0); // no record
  p.recordResult(1, t);
  assert.equal(p.stars(1), 1); // target ≤ score < 1.5x
  p.recordResult(1, Math.ceil(t * 1.5));
  assert.equal(p.stars(1), 2); // 1.5x ≤ score < 2x
  p.recordResult(1, t * 2);
  assert.equal(p.stars(1), 3); // ≥ 2x
});

// ---------- Target boundary regression guards ----------
//
// 목표 바로 아래 점수는 실패(다음 단계가 열리지 않음), 목표와 같은 점수는 통과.
test("PuzzleProgress: one point below the L2 target stays locked", () => {
  const p = new PuzzleProgress();
  const t = Puzzle.levelConfig(2).target;
  p.recordResult(1, Puzzle.levelConfig(1).target); // unlock L2
  p.recordResult(2, t - 1);
  assert.equal(p.unlocked(), 2, "L3 must NOT unlock below the target");
  assert.equal(p.bestScore(2), t - 1);
  assert.equal(p.stars(2), 0, "below target = 0 stars");
});

test("PuzzleProgress: hitting the L2 target exactly unlocks L3", () => {
  const p = new PuzzleProgress();
  const t = Puzzle.levelConfig(2).target;
  p.recordResult(1, Puzzle.levelConfig(1).target);
  p.recordResult(2, t);
  assert.equal(p.unlocked(), 3);
  assert.equal(p.stars(2), 1);
});

test("Puzzle.starRating: L100 boundary sits exactly at its target", () => {
  const cfg = Puzzle.levelConfig(100);
  assert.equal(Puzzle.starRating(cfg.target - 1, cfg.target), 0);
  assert.equal(Puzzle.starRating(cfg.target, cfg.target), 1);
});
