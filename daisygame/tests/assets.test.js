"use strict";
// gamemaker '데이지 퍼즐' 묶음을 게임에 연결한 부분의 테스트:
// 효과음이 나는 때(모델), 시트 그림으로 그리기와 그림이 없을 때의 물러남(그리기 엔진).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadGame } = require("./_bootstrap");

const MPEG = "data:audio/mpeg;base64,";
const OLD = "data:audio/mp3;base64,";       // 예전부터 있던 pop / clear 소리(<audio> 하나씩)

function load() {
  const env = loadGame();
  let t = 0;
  env.Sfx.now = () => (t += 1000);
  // 지금까지 난 새 효과음의 이름들. 부르면 기록을 비운다.
  env.heard = () => {
    const out = env.Audio.played.filter((s) => s.startsWith(MPEG)).map((s) => s.slice(MPEG.length));
    env.Audio.played.length = 0;
    return out;
  };
  env.fresh = () => {
    const g = new env.DaisyGame(100, 200, 0);
    g.init();
    return g;
  };
  return env;
}

// 꽃 0 의 잎 5 와 꽃 1 의 잎 3 만 남긴다. 꽃 0 을 시계 방향으로 한 번 돌리면 [0, 13] 쌍이 맞는다.
function stagePair(g, color, colorB = color) {
  for (const f of g.getFlowers()) {
    for (let i = 0; i < 6; i++) {
      f.leaf[i]._color = 0;
      f.leaf[i]._life = 0;
      f.leaf[i]._goldSnapshot = null;
    }
  }
  const flowers = g.getFlowers();
  flowers[0].set_direction(1);
  flowers[0].leaf[5]._color = color;
  flowers[0].leaf[5]._life = 15;
  flowers[1].leaf[3]._color = colorB;
  flowers[1].leaf[3]._life = 15;
}

// ---------------------------------------------------------------- 효과음이 나는 때

test("소리: 시작하면 start, 맞춘 것 없이 돌리면 turn", () => {
  const { fresh, heard, MODE_ENDLESS } = load();
  const g = fresh();
  g.start(MODE_ENDLESS);
  assert.deepEqual(heard(), ["start"]);
  stagePair(g, 2, 3);                     // 색이 달라 맞지 않는다
  g.turnFlower(0);
  assert.deepEqual(heard(), ["turn"]);
});

test("소리: 한 쌍을 맞추면 예전 pop 소리만 나고 종소리는 없다", () => {
  const { fresh, heard, Audio, MODE_ENDLESS } = load();
  const g = fresh();
  g.start(MODE_ENDLESS);
  heard();
  stagePair(g, 2);
  g.turnFlower(0);
  assert.equal(Audio.played.filter((s) => s === OLD).length, 1);
  assert.deepEqual(heard(), []);
});

test("소리: 퍼즐에서 연속으로 맞추면 종소리가 한 음씩 올라간다 (combo_1, combo_2, ... 5 에서 멈춤)", () => {
  const { fresh, heard } = load();
  const g = fresh();
  g.playPuzzleLevel(1);
  heard();
  const got = [];
  for (let i = 0; i < 7; i++) {
    stagePair(g, 3);
    g.turnFlower(0);
    got.push(heard().filter((n) => n.startsWith("combo_")).join());
  }
  assert.deepEqual(got, ["", "combo_1", "combo_2", "combo_3", "combo_4", "combo_5", "combo_5"]);
});

test("소리: 무지개와 황금 꽃잎은 제 소리를 낸다", () => {
  const { fresh, heard, MODE_ENDLESS } = load();
  const g = fresh();
  g.start(MODE_ENDLESS);
  heard();
  stagePair(g, 8, 4);                     // 무지개 + 아무 색
  g.turnFlower(0);
  assert.deepEqual(heard(), ["rainbow"]);
  stagePair(g, 9, 9);                     // 황금 + 황금
  g.turnFlower(0);
  assert.deepEqual(heard(), ["coin"]);
});

test("소리: 황금 꽃잎이 나타나면 golden 과 반짝임 둘", () => {
  const { fresh, heard, Effects, MODE_ENDLESS } = load();
  const g = fresh();
  g.start(MODE_ENDLESS);
  heard();
  Effects.reset();
  assert.equal(g._trySpawnGolden(), true);
  assert.deepEqual(heard(), ["golden"]);
  assert.equal(Effects.anims.length, 2);
  assert.ok(Effects.anims.every((a) => a.kind === "sparkle"));
  // 이미 있으면 다시 나오지 않고 소리도 없다.
  assert.equal(g._trySpawnGolden(), false);
  assert.deepEqual(heard(), []);
});

test("소리: 아케이드는 마지막 5초에 똑딱, 끝나면 timeup", () => {
  const { fresh, heard, MODE_ARCADE } = load();
  const g = fresh();
  g.start(MODE_ARCADE);
  heard();
  g._goldenCooldown = 1e9;                // 황금 꽃잎 소리가 섞이지 않게
  g._timerTicks = 6 * 33 + 1;             // 6초 남짓
  const ticks = [];
  while (g.isPlayState()) {
    g.increaseTick();
    for (const n of heard()) ticks.push(n + "@" + g._timerTicks);
  }
  assert.deepEqual(ticks, ["tick@165", "tick@132", "tick@99", "tick@66", "tick@33", "timeup@0"]);
});

test("소리: 퍼즐은 목표를 넘기면 win, 못 넘기면 fail", () => {
  const { fresh, heard, Puzzle } = load();
  const target = Puzzle.levelConfig(1).target;
  const g = fresh();
  g.playPuzzleLevel(1);
  g.increaseScore(target);
  heard();
  g._enterGameOver();
  assert.deepEqual(heard(), ["win"]);
  const g2 = fresh();
  g2.playPuzzleLevel(1);
  g2.increaseScore(target - 1);
  heard();
  g2._enterGameOver();
  assert.deepEqual(heard(), ["fail"]);
});

test("소리: 퍼즐에서 점수가 별 기준을 넘는 순간마다 star 와 반짝임 (1배, 1.5배, 2배)", () => {
  const { fresh, heard, Effects, Puzzle, MODE_ENDLESS } = load();
  const target = Puzzle.levelConfig(1).target;
  const g = fresh();
  g.playPuzzleLevel(1);
  heard();
  Effects.reset();
  g.increaseScore(target - 1);
  assert.deepEqual(heard(), []);
  g.increaseScore(1);
  assert.deepEqual(heard(), ["star"]);
  g.increaseScore(1);                     // 같은 별 안에서는 다시 나지 않는다
  assert.deepEqual(heard(), []);
  g.increaseScore(target);                // 1.5배와 2배를 한꺼번에 넘어도 한 번
  assert.deepEqual(heard(), ["star"]);
  assert.equal(Effects.anims.length, 2);
  // 퍼즐이 아니면 별이 없다.
  const e = fresh();
  e.start(MODE_ENDLESS);
  heard();
  e.increaseScore(target * 3);
  assert.deepEqual(heard(), []);
});

test("소리: 소리를 끄면 아무 소리도 나지 않는다", () => {
  const { fresh, heard, Audio, MODE_ENDLESS } = load();
  const g = fresh();
  g.togglePlayMusic();
  g.start(MODE_ENDLESS);
  stagePair(g, 2, 3);
  g.turnFlower(0);
  stagePair(g, 2);
  g.turnFlower(0);
  g._trySpawnGolden();
  g._enterGameOver();
  assert.deepEqual(heard(), []);
  assert.equal(Audio.made.filter((a) => a.src.startsWith(MPEG)).length, 0);
});

// ---------------------------------------------------------------- 이펙트

test("Effects: 터짐과 반짝임은 여덟 장을 두 틱씩 보여 주고 사라진다", () => {
  const { Effects } = load();
  Effects.reset();
  Effects.burst(10, 20, "#FFB6C1", 6);
  Effects.sparkle(30, 40);
  assert.deepEqual(Effects.anims.map((a) => [a.kind, a.x, a.y, a.color]),
    [["burst", 10, 20, "#FFB6C1"], ["sparkle", 30, 40, "#FFFFFF"]]);
  const frames = [];
  const total = Effects.ANIM_FRAMES * Effects.TICKS_PER_FRAME;
  for (let i = 0; i < total; i++) {
    frames.push(Effects.animFrame(Effects.anims[0]));
    assert.equal(Effects.anims.length, 2, "tick " + i);
    Effects.tick();
  }
  assert.deepEqual(frames, [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
  assert.equal(Effects.anims.length, 0);
});

test("Effects: 이펙트는 MAX_ANIMS 개까지만 (오래된 것부터 버림), 입자는 돌면서 난다", () => {
  const { Effects } = load();
  Effects.reset();
  for (let i = 0; i < Effects.MAX_ANIMS + 5; i++) Effects.sparkle(i, 0);
  assert.equal(Effects.anims.length, Effects.MAX_ANIMS);
  assert.equal(Effects.anims[0].x, 5);
  Effects.reset();
  assert.equal(Effects.anims.length, 0);
  Effects.burst(0, 0, "#fff", 9);
  assert.deepEqual(Effects.particles.map((p) => p.shape), [0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const p = Effects.particles[0];
  const rot = p.rot;
  Effects.tick();
  assert.ok(Math.abs(p.rot - (rot + p.spin)) < 1e-12);
});

// ---------------------------------------------------------------- 그리기

// 부른 것을 적어 두는 가짜 2D 컨텍스트. 속성은 그대로 담고, 모르는 이름은 기록하는 함수로 돌려준다.
function fakeContext() {
  const calls = [];
  const state = { globalAlpha: 1 };
  const ctx = new Proxy(state, {
    get(t, k) {
      if (k in t) return t[k];
      return (...args) => {
        calls.push([k, args]);
        if (typeof k === "string" && k.startsWith("create")) return { addColorStop() {} };
        if (k === "measureText") return { width: 10 };
        return undefined;
      };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return { ctx, calls };
}

// 꽃잎은 태어날 때 크기 0 에서 자라므로, 그리기 테스트는 다 자란 뒤의 판을 쓴다.
function grown(env) {
  const g = env.fresh();
  g.start(env.MODE_ENDLESS);
  for (let i = 0; i < 20; i++) g.increaseTick();
  return g;
}

const CANVAS = { width: 400, height: 600 };

function drawOnce(env, g, ready) {
  const tiles = { complete: ready, naturalWidth: ready ? 1024 : 0, naturalHeight: ready ? 896 : 0 };
  const scene = { complete: ready, naturalWidth: ready ? 1024 : 0, naturalHeight: ready ? 768 : 0 };
  const T = env.DrawEngine.TILE;
  const { ctx, calls } = fakeContext();
  env.setCanvas(CANVAS, ctx);
  new env.DrawEngine(g, { images: { tiles, scene } }).OnDraw();
  const images = calls.filter((c) => c[0] === "drawImage").map((c) => c[1]);
  return {
    calls, tiles, scene,
    // 시트에서 그린 칸 번호들(그린 순서대로)
    cells: images.filter((a) => a[0] === tiles).map((a) => (a[2] / T) * 8 + a[1] / T),
    sceneDraws: images.filter((a) => a[0] === scene),
    texts: calls.filter((c) => c[0] === "fillText").map((c) => c[1][0]),
  };
}

test("DrawEngine: 칸 번호와 꽃잎 색의 대응", () => {
  const { DrawEngine } = load();
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(DrawEngine.petalCell), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([0, -1, 10].map(DrawEngine.petalCell), [-1, -1, -1]);
  assert.deepEqual(DrawEngine.cellXY(0), [0, 0]);
  const T = DrawEngine.TILE;
  assert.equal(T, 128);
  assert.deepEqual(DrawEngine.cellXY(9), [T, T]);
  assert.deepEqual(DrawEngine.cellXY(55), [7 * T, 6 * T]);
  // 기호 표의 칸은 모두 시트 안의 아이콘·단추 칸이다.
  for (const cell of Object.values(DrawEngine.GLYPH_CELL)) assert.ok(cell >= 16 && cell <= 31);
  assert.ok(Math.abs(DrawEngine.PETAL_CELL_PER_LENGTH * 1.66 - 2) < 1e-12);
});

test("DrawEngine: 시트의 크기가 그리기 엔진의 가정(8열 7행 × 128, 배경 2장)과 맞는다", () => {
  const { DrawEngine } = load();
  const size = (file) => {
    const b = fs.readFileSync(path.join(__dirname, "..", "img", file));
    assert.equal(b.subarray(1, 4).toString(), "PNG", file);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];      // IHDR 의 너비, 높이
  };
  assert.deepEqual(size("daisy_tiles.png"), [DrawEngine.SHEET_COLS * DrawEngine.TILE, 7 * DrawEngine.TILE]);
  const [w, h] = size("daisy_scene.png");
  assert.equal((w / 2) / h, 400 / 600);                    // 배경 한 장은 논리 화면과 같은 2:3
});

test("DrawEngine: 플레이 화면은 배경·꽃잎·꽃 한가운데·화살표·단추를 시트에서 그린다", () => {
  const env = load();
  const g = grown(env);
  const C = env.DrawEngine.CELL;
  const d = drawOnce(env, g, true);
  // 배경: 낮(시트의 왼쪽 절반)을 화면 전체에.
  assert.deepEqual(d.sceneDraws, [[d.scene, 0, 0, 512, 768, 0, 0, 400, 600]]);
  const count = (cell) => d.cells.filter((c) => c === cell).length;
  const flowers = g.getFlowers();
  assert.equal(count(C.CENTER), flowers.length);
  assert.equal(count(C.ARROW_CW) + count(C.ARROW_CCW), flowers.length);
  assert.equal(count(C.ARROW_CCW), flowers.filter((f) => f.direction() === -1).length);
  const alive = flowers.reduce((n, f) => n + f.leaf.filter((l) => l.color() >= 1 && l.color() <= 7 && l.size() > 0).length, 0);
  assert.equal(d.cells.filter((c) => c >= 0 && c <= 6).length, alive);
  assert.ok(alive > 0);
  assert.equal(count(C.BTN_PAUSE), 1);
  assert.equal(count(C.BTN_SOUND_ON), 1);
  assert.equal(count(C.CLOUD), 3);
  // 꽃잎은 꽃 한가운데보다 먼저 그려 원반 밑으로 들어간다.
  assert.ok(d.cells.indexOf(C.CENTER) > d.cells.findIndex((c) => c <= 6));
  // 소리를 끄면 단추 그림이 바뀐다.
  g.togglePlayMusic();
  assert.equal(drawOnce(env, g, true).cells.filter((c) => c === C.BTN_SOUND_OFF).length, 1);
});

test("DrawEngine: 꽃잎 그림의 크기와 자리는 예전 벡터 꽃잎과 같다", () => {
  const env = load();
  const g = grown(env);
  const d = drawOnce(env, g, true);
  // 각이 0 인 꽃잎(잎 0)은 돌리지 않고 바로 그린다: drawImage(img, sx, sy, T, T, dx, dy, size, size)
  const f = g.getFlowers()[0];
  const leaf = f.leaf[0];
  const length = f.small_radius() * 3.4 * (leaf.size() / f.small_radius());
  const size = length * env.DrawEngine.PETAL_CELL_PER_LENGTH;
  const hit = d.calls.filter((c) => c[0] === "drawImage" && c[1][0] === d.tiles && c[1][2] === 0)
    .map((c) => c[1]).find((a) => Math.abs(a[5] - (f.x + f.radius - size / 2)) < 1e-9 && Math.abs(a[6] - (f.y - size / 2)) < 1e-9);
  assert.ok(hit, "잎 0 의 그림을 찾지 못함");
  assert.equal(hit[1], (leaf.color() - 1) * env.DrawEngine.TILE);
  assert.equal(hit[3], env.DrawEngine.TILE);
  assert.ok(Math.abs(hit[7] - size) < 1e-9 && Math.abs(hit[8] - size) < 1e-9);
  // 그림 속 꽃잎의 길이(칸의 0.83배)가 벡터 꽃잎의 길이와 같다.
  assert.ok(Math.abs(size * 0.83 - length) < 1e-9);
});

test("DrawEngine: 퍼즐은 해 질 녘 배경, 처음 화면은 아이콘 그림(이모지 글자 없음)", () => {
  const env = load();
  const g = env.fresh();
  const C = env.DrawEngine.CELL;
  const idle = drawOnce(env, g, true);
  assert.equal(idle.sceneDraws[0][1], 0);
  for (const cell of [C.ICON_ARCADE, C.ICON_PUZZLE, C.ICON_ENDLESS, C.TROPHY, C.DAISY_WHITE, C.DAISY_PINK]) {
    assert.ok(idle.cells.includes(cell), "칸 " + cell);
  }
  const glyphs = Object.keys(env.DrawEngine.GLYPH_CELL);
  assert.equal(idle.texts.filter((t) => glyphs.includes(t)).length, 0);
  g.playPuzzleLevel(1);
  const puzzle = drawOnce(env, g, true);
  assert.equal(puzzle.sceneDraws[0][1], 512);               // 시트의 오른쪽 절반
  // 단계 고르기 화면: 잠긴 99칸에 자물쇠, 배경은 해 질 녘.
  g.exitToLevelSelect();
  const select = drawOnce(env, g, true);
  assert.equal(select.cells.filter((c) => c === C.LOCK).length, 99);
  assert.equal(select.sceneDraws[0][1], 512);
});

test("DrawEngine: 시트를 못 읽었으면 예전 벡터 그림과 이모지로 물러난다", () => {
  const env = load();
  const g = env.fresh();
  const idle = drawOnce(env, g, false);
  assert.equal(idle.calls.filter((c) => c[0] === "drawImage" && c[1][0] !== undefined && c[1].length === 9).length, 0);
  assert.ok(idle.texts.includes("\u{1F9E9}"));
  assert.ok(idle.calls.some((c) => c[0] === "fillRect"));   // 배경은 두 색 칠
  g.start(env.MODE_ENDLESS);
  for (let i = 0; i < 20; i++) g.increaseTick();          // 꽃잎이 다 자랄 때까지
  env.Effects.burst(100, 100, "#FFB6C1");
  const play = drawOnce(env, g, false);
  assert.equal(play.cells.length, 0);
  assert.ok(play.calls.filter((c) => c[0] === "bezierCurveTo").length > 0);   // 벡터 꽃잎
  assert.ok(play.texts.includes("\u{1F50A}"));
});

test("DrawEngine: 물들이는 캔버스를 만들 수 없는 환경에서도 이펙트가 있는 프레임을 그린다", () => {
  const env = load();
  const g = grown(env);
  env.Effects.burst(100, 100, "#FFB6C1");
  env.Effects.sparkle(50, 50);
  // Node 에는 document 가 없어 물든 시트를 만들지 못한다: 입자는 색 점으로 그리고 예외는 없다.
  const d = drawOnce(env, g, true);
  assert.ok(d.calls.filter((c) => c[0] === "arc").length >= 7);
  assert.equal(d.cells.filter((c) => c >= 32 && c <= 51).length, 0);
});

// ---------------------------------------------------------------- 해상도

test("DrawEngine: 버퍼 배율로 변환을 걸고 논리 좌표로 그린 뒤, 늘이지 않고 화면에 옮긴다", () => {
  const env = load();
  const g = grown(env);
  env.Effects.callout("x1.20", "combo");          // 콜아웃은 그릴 때 변환을 바꿨다가 되돌린다
  env.setBufScale(2.7);
  CANVAS.width = 1080;
  CANVAS.height = 1620;
  try {
    const d = drawOnce(env, g, true);
    const transforms = d.calls.filter((c) => c[0] === "setTransform").map((c) => c[1]);
    // 프레임 처음에 한 번, 콜아웃마다 되돌리며 한 번. 어느 것도 배율을 1 로 되돌리지 않는다.
    assert.ok(transforms.length >= 2);
    for (const t of transforms) assert.deepEqual(t, [2.7, 0, 0, 2.7, 0, 0]);
    assert.equal(d.calls[0][0], "setTransform");
    // 지우기는 논리 좌표 전체, 배경도 논리 좌표 400×600 에.
    assert.deepEqual(d.calls.filter((c) => c[0] === "clearRect").map((c) => c[1]), [[0, 0, 400, 600], [0, 0, 1080, 1620]]);
    assert.deepEqual(d.sceneDraws[0].slice(5), [0, 0, 400, 600]);
    // 마지막에 버퍼를 화면 캔버스 크기 그대로 옮긴다.
    const last = d.calls.filter((c) => c[0] === "drawImage").pop()[1];
    assert.deepEqual(last, [CANVAS, 0, 0, 1080, 1620]);
  } finally {
    env.setBufScale(1);
    CANVAS.width = 400;
    CANVAS.height = 600;
  }
});
