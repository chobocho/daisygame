#!/usr/bin/env node
"use strict";
// 퍼즐 방식의 난이도 시뮬레이터: 진짜 모델(js/daisygame.js)을 화면 없이 돌려 '초보 봇'이 낸 점수의 분포를 재고,
// 단계마다 정해 둔 통과 확률이 나오는 목표 점수를 찾는다.
//
//   node util/puzzle_sim.js                 지금 목표로 단계별 통과 확률을 잰다 (4구간 요약 + 표본 단계)
//   node util/puzzle_sim.js --tune          목표 점수 표를 새로 계산해 찍는다 (--write 를 붙이면 js/puzzle.js 의 Puzzle.TARGETS 를 바꿔 쓴다)
//   옵션: --games N (구성마다 돌릴 판 수, 기본 4000)  --seed S (기본 1)
//
// 초보 봇 (BEGINNER):
//   - 한 번 누르고 다음 누름까지 24~44틱(0.72~1.32초, 균등)을 쉰다.
//   - 누를 때, 한 번 돌리면 맞는 꽃이 있으면 55% 확률로 그것을 알아보고 그중 하나를 누른다(더 좋은 수를 고르지 않음).
//   - 못 알아봤거나 맞는 꽃이 없으면 아무 꽃이나 누른다. 연속 콤보를 노리거나 몇 수 앞을 보지 않는다.
//
// 재현성: 게임과 봇이 쓰는 Math.random 을 씨앗 있는 mulberry32 로 바꿔 끼우므로 같은 씨앗이면 결과가 같다.

const path = require("node:path");
const { loadGame } = require(path.join(__dirname, "..", "tests", "_bootstrap"));

const BEGINNER = { name: "beginner", waitMin: 24, waitMax: 44, spot: 0.55 };

// 구간별 통과 확률 목표(초보 봇 기준). 단계 1~25, 26~50, 51~75, 76~100.
const BAND_PASS = [1.0, 0.8, 0.6, 0.4];
// 첫 구간의 '100%'는 표본의 가장 낮은 점수보다도 이만큼 낮게 잡는다(표본에 없던 불운에도 통과하도록).
const SURE_MARGIN = 0.9;

// mulberry32: 32비트 상태 하나로 도는 작은 난수기. 주기 2^32, 시뮬레이션용으로 충분히 고르다.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const bandOf = (level) => Math.min(3, Math.floor((level - 1) / 25));

// 한 판을 끝까지 돌려 점수를 돌려준다. env 는 loadGame() 의 결과(되쓴다), rand 는 이 판의 난수기.
function playOnce(env, level, bot, rand) {
  const saved = Math.random;
  Math.random = rand;
  try {
    env._store.clear();                       // 진행 기록이 다음 판에 넘어가지 않게
    const g = new env.DaisyGame(100, 200, 0);
    g.init();
    g.togglePlayMusic();                      // 소리 끔: <audio> 대역을 만들지 않는다
    g.playPuzzleLevel(level);
    const n = g.getFlowers().length;
    const span = bot.waitMax - bot.waitMin + 1;
    let wait = bot.waitMin + Math.floor(rand() * span);
    const good = [];
    while (g.isPlayState()) {
      g.increaseTick();
      if (--wait > 0) continue;
      wait = bot.waitMin + Math.floor(rand() * span);
      let pick = -1;
      if (rand() < bot.spot) {
        good.length = 0;
        for (let f = 0; f < n; f++) if (g.countMatchesIfTurned(f) > 0) good.push(f);
        if (good.length) pick = good[Math.floor(rand() * good.length)];
      }
      if (pick < 0) pick = Math.floor(rand() * n);
      g.turnFlower(pick);
    }
    env.Effects.reset();
    return g.score();
  } finally {
    Math.random = saved;
  }
}

// 단계 level 을 games 판 돌린 점수들(오름차순).
function scoresOf(env, level, bot, games, seed) {
  const out = new Int32Array(games);
  for (let i = 0; i < games; i++) out[i] = playOnce(env, level, bot, mulberry32(seed * 1000003 + level * 7919 + i));
  return out.sort();
}

// 오름차순 점수에서 '통과 확률이 pass 이상'이 되는 가장 높은 목표.
// 목표 T 의 통과 확률 = (점수 >= T 인 판) / 전체 이므로, 아래에서 k = floor((1-pass)·n) 번째 점수가 답이다.
function targetFor(sorted, pass) {
  if (pass >= 1) return Math.max(1, Math.floor(sorted[0] * SURE_MARGIN));
  // (1 - 0.8) * 100 이 19.999... 가 되는 부동소수점 오차를 작은 값을 더해 막는다.
  const k = Math.min(sorted.length - 1, Math.floor((1 - pass) * sorted.length + 1e-9));
  return Math.max(1, sorted[k]);
}

function passRate(sorted, target) {
  // 이분 탐색으로 target 이상인 첫 자리를 찾는다: O(log n).
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] >= target) hi = mid; else lo = mid + 1;
  }
  return (sorted.length - lo) / sorted.length;
}

// 판의 구성(꽃 수, 색 수, 시간)이 같은 단계들은 점수 분포가 같다: 구성마다 한 번만 돌린다.
function distributions(env, bot, games, seed, log) {
  const byKey = new Map();
  const perLevel = [];
  for (let L = 1; L <= env.Puzzle.MAX_LEVEL; L++) {
    const c = env.Puzzle.levelConfig(L);
    const key = c.flowers + "/" + c.colors + "/" + c.timeSeconds;
    if (!byKey.has(key)) {
      byKey.set(key, scoresOf(env, L, bot, games, seed));
      if (log) {
        const s = byKey.get(key);
        const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
        log(`  꽃 ${c.flowers} 색 ${c.colors} ${c.timeSeconds}초 (단계 ${L}~): 최소 ${s[0]}  20% ${q(0.2)}  40% ${q(0.4)}  중앙 ${q(0.5)}  60% ${q(0.6)}  최대 ${s[s.length - 1]}`);
      }
    }
    perLevel.push(byKey.get(key));
  }
  return perLevel;            // perLevel[L-1] = 그 단계 구성의 점수들
}

function tune(env, bot, games, seed, log) {
  const dist = distributions(env, bot, games, seed, log);
  return dist.map((s, i) => targetFor(s, BAND_PASS[bandOf(i + 1)]));
}

function measure(env, bot, games, seed, log) {
  const dist = distributions(env, bot, games, seed, log);
  return dist.map((s, i) => passRate(s, env.Puzzle.levelConfig(i + 1).target));
}

module.exports = { BEGINNER, BAND_PASS, mulberry32, bandOf, playOnce, scoresOf, targetFor, passRate, tune, measure };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (name, dflt) => {
    const i = args.indexOf(name);
    return i >= 0 ? Number(args[i + 1]) : dflt;
  };
  const games = opt("--games", 4000);
  const seed = opt("--seed", 1);
  const env = loadGame();
  const log = (s) => console.log(s);
  if (args.includes("--tune")) {
    log(`초보 봇 점수 분포 (구성마다 ${games}판, 씨앗 ${seed})`);
    const targets = tune(env, BEGINNER, games, seed, log);
    const rows = [];
    for (let i = 0; i < targets.length; i += 10) rows.push("        " + targets.slice(i, i + 10).join(", ") + ",");
    log("\n// Puzzle.TARGETS:");
    log(rows.join("\n"));
    if (args.includes("--write")) {
      const fs = require("node:fs");
      const file = path.join(__dirname, "..", "js", "puzzle.js");
      const src = fs.readFileSync(file, "utf8");
      const out = src.replace(/(static TARGETS = \[\n)[\s\S]*?(\n    \];)/, (m, head, tail) => head + rows.join("\n") + tail);
      if (out === src && !src.includes(rows.join("\n"))) throw new Error("js/puzzle.js 에서 Puzzle.TARGETS 를 찾지 못했다");
      fs.writeFileSync(file, out);
      log("\njs/puzzle.js 를 고쳤다.");
    }
  } else {
    log(`초보 봇 통과 확률 (구성마다 ${games}판, 씨앗 ${seed})`);
    const rates = measure(env, BEGINNER, games, seed, log);
    log("");
    for (let b = 0; b < 4; b++) {
      const part = rates.slice(b * 25, b * 25 + 25);
      const mean = part.reduce((a, x) => a + x, 0) / part.length;
      log(`단계 ${b * 25 + 1}~${b * 25 + 25}: 목표 ${(BAND_PASS[b] * 100).toFixed(0)}%  평균 ${(mean * 100).toFixed(1)}%  (최소 ${(Math.min(...part) * 100).toFixed(1)}%, 최대 ${(Math.max(...part) * 100).toFixed(1)}%)`);
    }
    log("");
    for (const L of [1, 10, 25, 26, 40, 50, 51, 60, 75, 76, 90, 100]) {
      const c = env.Puzzle.levelConfig(L);
      log(`  단계 ${String(L).padStart(3)}: 꽃 ${c.flowers} 색 ${c.colors}  목표 ${String(c.target).padStart(5)}  통과 ${(rates[L - 1] * 100).toFixed(1)}%`);
    }
  }
}
