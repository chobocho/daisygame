"use strict";
// Bootstrap that loads the game's browser-style script files into a Node
// process by evaluating their concatenated source inside `new Function`.
// Each script's top-level class declaration becomes a lexical binding inside
// the wrapper, and the trailing `return` extracts the ones we want.
//
// We do NOT load audio.js (its huge base64 strings are irrelevant for unit
// tests) or image_loader.js (DOM dependency); for daisygame.js we inject
// minimal stubs in place of those.

const fs = require("node:fs");
const path = require("node:path");

const JS_DIR = path.join(__dirname, "..", "js");

function read(file) {
  return fs.readFileSync(path.join(JS_DIR, file), "utf8");
}

// Files that have no DOM dependency.
const CORE_FILES = ["util.js", "effects.js", "puzzle.js", "score.js", "leaf.js", "flower.js"];

// Source fragment that wires a Map-backed localStorage stub into the IIFE.
// Tests reach the underlying Map (`_store`) via the returned object so they
// can clear state between cases or simulate storage exceptions.
const STORAGE_STUB = `
  const _store = new Map();
  const localStorage = {
    getItem(k) { return _store.has(k) ? _store.get(k) : null; },
    setItem(k, v) { _store.set(k, String(v)); },
    removeItem(k) { _store.delete(k); },
    clear() { _store.clear(); },
  };
`;

function loadCore() {
  const body = `
    "use strict";
    const console = { log() {}, warn() {}, error() {} };
    ${STORAGE_STUB}
    ${CORE_FILES.map(read).join("\n\n")}
    return { Score, Leaf, Flower, Effects, Puzzle, PuzzleProgress, LocalDB, _store, localStorage };
  `;
  return new Function(body)();
}

function loadGame() {
  // Audio 는 재생 기록을 남긴다: 테스트가 `Audio.played` 로 어떤 소리가 났는지 본다.
  // SOUND_DATA 는 이름만 있는 가짜다(진짜 sound_data.js 는 base64 가 수백 KB 라 읽지 않는다).
  const stubs = `
    const pop_sound = "";
    const clear_sound = "";
    class Audio {
      constructor(src) { this.src = src || ""; this.volume = 1; this.currentTime = 0; this.loop = false; this.paused = true; Audio.made.push(this); }
      play() { this.paused = false; Audio.played.push(this.src); }
      pause() { this.paused = true; }
    }
    Audio.played = [];   // play() 를 부른 순서대로의 src
    Audio.made = [];     // 만들어진 <audio> 들
    const SOUND_NAMES = ["turn", "pop", "combo_1", "combo_2", "combo_3", "combo_4", "combo_5", "clear", "power",
      "golden", "coin", "rainbow", "click", "start", "tick", "win", "star", "timeup", "fail", "bee",
      "music_garden", "music_puzzle"];
    const SOUND_DATA = {};
    for (const n of SOUND_NAMES) SOUND_DATA[n] = n;
    const SOUND_LOOP_SECONDS = { music_garden: 12.16, music_puzzle: 14.72 };
  `;
  // values.js declares mode IDs (MODE_ARCADE/PUZZLE/ENDLESS); load it so the
  // tests can reference the same constants the production code uses.
  const files = ["util.js", "sfx.js", "effects.js", "puzzle.js", "score.js", "leaf.js", "flower.js", "values.js", "daisygame.js", "game_engine.js", "draw_engine.js"];
  const body = `
    "use strict";
    const console = { log() {}, warn() {}, error() {} };
    ${STORAGE_STUB}
    ${stubs}
    ${files.map(read).join("\n\n")}
    return {
      Score, Leaf, Flower, Effects, Puzzle, PuzzleProgress,
      DaisyGame, GameEngine, DrawEngine, LocalDB,
      MODE_ARCADE, MODE_PUZZLE, MODE_ENDLESS,
      S_KEY, MENU_KEY, LEVEL_SELECT_KEY, NEXT_LEVEL_KEY,
      MODE_ARCADE_KEY, MODE_PUZZLE_KEY, MODE_ENDLESS_KEY,
      _store, localStorage,
      Sfx, Audio, SOUND_NAMES,
      // 그리기 테스트용: 가짜 캔버스를 전역(values.js 의 let)에 끼운다.
      setCanvas(c, ctx) { canvas = c; bufCanvas = c; bufCtx = ctx; cvs = ctx; },
      // 버퍼 배율(논리 좌표 1 → 버퍼 픽셀)을 바꿔 끼운다.
      setBufScale(k) { gBufScale = k; },
    };
  `;
  return new Function(body)();
}

module.exports = { loadCore, loadGame };
