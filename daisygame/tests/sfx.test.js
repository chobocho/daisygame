"use strict";
// 소리 관리자(js/sfx.js)와 만들어진 소리 자료(js/sound_data.js)의 테스트.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadGame } = require("./_bootstrap");

const ROOT = path.join(__dirname, "..");
const MPEG = "data:audio/mpeg;base64,";

// loadGame() 은 부를 때마다 클래스들을 새로 만든다. 테스트마다 새로 불러 Sfx 의 상태가 섞이지 않게 한다.
// 시계는 부를 때마다 1초씩 가게 해 '같은 소리 연달아 내기' 제한에 걸리지 않게 한다.
function load() {
  const env = loadGame();
  let t = 0;
  env.Sfx.now = () => (t += 1000);
  env.names = () => env.Audio.played.filter((s) => s.startsWith(MPEG)).map((s) => s.slice(MPEG.length));
  return env;
}

// sync() 가 읽는 게임 상태의 대역.
function gameLike(state, mode = 0, sound = true) {
  return {
    isPlayMusic: () => sound,
    isPlayState: () => state === "play",
    isPauseState: () => state === "pause",
    mode: () => mode,
  };
}

test("Sfx.play: 아는 소리만 내고, 낸 소리는 data URI 로 재생된다", () => {
  const { Sfx, Audio, names } = load();
  assert.equal(Sfx.play("pop"), true);
  assert.equal(Sfx.play("no_such_sound"), false);
  assert.deepEqual(names(), ["pop"]);
  assert.equal(Audio.made.length, 1);
  assert.equal(Audio.made[0].src, MPEG + "pop");
});

test("Sfx.play: <audio> 를 POOL_SIZE 개까지만 만들어 돌려 쓴다", () => {
  const { Sfx, Audio } = load();
  for (let i = 0; i < Sfx.POOL_SIZE * 2 + 1; i++) assert.equal(Sfx.play("turn"), true);
  assert.equal(Audio.made.length, Sfx.POOL_SIZE);
  assert.equal(Audio.played.length, Sfx.POOL_SIZE * 2 + 1);
  // 다시 쓸 때마다 처음으로 되감는다.
  for (const el of Audio.made) assert.equal(el.currentTime, 0);
  // 다른 소리는 제 풀을 따로 갖는다.
  Sfx.play("click");
  assert.equal(Audio.made.length, Sfx.POOL_SIZE + 1);
});

test("Sfx.play: 같은 소리는 MIN_GAP_MS 안에 다시 나지 않고, 다른 소리는 난다", () => {
  const { Sfx, names } = load();
  let now = 5000;
  Sfx.now = () => now;
  assert.equal(Sfx.play("pop"), true);
  assert.equal(Sfx.play("pop"), false);
  assert.equal(Sfx.play("turn"), true);
  now += Sfx.MIN_GAP_MS - 1;
  assert.equal(Sfx.play("pop"), false);
  now += 1;
  assert.equal(Sfx.play("pop"), true);
  assert.deepEqual(names(), ["pop", "turn", "pop"]);
});

test("Sfx.play: 음량은 0..1 로 잘리고 SFX_VOLUME 이 곱해진다", () => {
  const { Sfx, Audio } = load();
  Sfx.play("pop", 0.5);
  assert.ok(Math.abs(Audio.made[0].volume - 0.5 * Sfx.SFX_VOLUME) < 1e-9);
  Sfx.play("turn", 9);
  assert.equal(Audio.made[1].volume, 1);
  Sfx.play("click", -3);
  assert.equal(Audio.made[2].volume, 0);
});

test("Sfx.sync: 플레이 중에는 방식에 맞는 곡이 되풀이된다 (Web Audio 가 없으면 <audio loop>)", () => {
  const { Sfx, Audio, names } = load();
  Sfx.sync(gameLike("play", 0));
  assert.equal(Sfx.currentTrack(), "music_garden");
  assert.equal(Sfx.isMusicPlaying(), true);
  assert.deepEqual(names(), ["music_garden"]);
  assert.equal(Audio.made[0].loop, true);
  assert.equal(Audio.made[0].volume, Sfx.MUSIC_VOLUME);
  // 같은 상태로 다시 불러도 곡을 다시 틀지 않는다(매 틱 부르는 함수다).
  for (let i = 0; i < 50; i++) Sfx.sync(gameLike("play", 2));
  assert.equal(Audio.made.length, 1);
  assert.equal(Audio.played.length, 1);
  // 퍼즐로 바뀌면 곡이 바뀐다.
  Sfx.sync(gameLike("play", 1));
  assert.equal(Sfx.currentTrack(), "music_puzzle");
  assert.equal(Audio.made[0].paused, true);
  assert.equal(Audio.made[1].paused, false);
});

test("Sfx.sync: 멈춤은 그 자리에서 멈췄다가 이어지고, 처음 화면·끝은 곡을 내린다", () => {
  const { Sfx, Audio } = load();
  Sfx.sync(gameLike("play", 0));
  const el = Audio.made[0];
  Sfx.sync(gameLike("pause", 0));
  assert.equal(Sfx.isMusicPlaying(), false);
  assert.equal(Sfx.currentTrack(), "music_garden");   // 곡은 걸려 있다
  assert.equal(el.paused, true);
  Sfx.sync(gameLike("play", 0));
  assert.equal(Sfx.isMusicPlaying(), true);
  assert.equal(el.paused, false);
  assert.equal(Audio.made.length, 1);                 // 같은 <audio> 로 이어서
  Sfx.sync(gameLike("idle", 0));
  assert.equal(Sfx.currentTrack(), null);
  assert.equal(el.paused, true);
  // 다음 판은 처음부터(새 <audio>).
  Sfx.sync(gameLike("play", 0));
  assert.equal(Audio.made.length, 2);
});

test("Sfx.sync: 소리를 끄면 플레이 중에도 음악이 없다", () => {
  const { Sfx, Audio } = load();
  Sfx.sync(gameLike("play", 0, false));
  assert.equal(Sfx.currentTrack(), null);
  assert.equal(Audio.made.length, 0);
  Sfx.sync(gameLike("play", 0, true));
  assert.equal(Sfx.currentTrack(), "music_garden");
  Sfx.sync(gameLike("play", 0, false));
  assert.equal(Sfx.currentTrack(), null);
  assert.equal(Audio.made[0].paused, true);
});

test("Sfx.loopOf: 첫 소리가 나는 표본에서 원본 길이만큼을 되풀이 구간으로 잡는다", () => {
  const { Sfx } = load();
  const data = new Float32Array(3000);
  for (let i = 1105; i < data.length; i++) data[i] = 0.5;   // MP3 인코더가 앞에 붙이는 무음 1105표본
  data[10] = Sfx.SILENCE;                                    // 문턱 이하는 무음으로 본다
  const buffer = { getChannelData: () => data, sampleRate: 1000, duration: 3.0 };
  const loop = Sfx.loopOf(buffer, 1.5);
  assert.ok(Math.abs(loop.start - 1.105) < 1e-9);
  assert.ok(Math.abs(loop.end - 2.605) < 1e-9);
  // 길이가 버퍼를 넘으면 버퍼 끝까지, 길이를 모르면 통째로.
  assert.equal(Sfx.loopOf(buffer, 9).end, 3.0);
  assert.equal(Sfx.loopOf(buffer, undefined).end, 3.0);
  // 통째로 무음이면 처음부터.
  const silent = { getChannelData: () => new Float32Array(100), sampleRate: 1000, duration: 0.1 };
  assert.equal(Sfx.loopOf(silent, 0.05).start, 0);
});

test("Sfx.bytes: base64 를 바이트로 푼다", () => {
  const { Sfx } = load();
  assert.deepEqual(Array.from(new Uint8Array(Sfx.bytes("AQID/w=="))), [1, 2, 3, 255]);
  assert.equal(Sfx.bytes("").byteLength, 0);
});

test("sound_data.js: 게임이 쓰는 소리가 모두 MP3 로 들어 있고 음악의 길이가 적혀 있다", () => {
  const { SOUND_NAMES } = load();
  const src = fs.readFileSync(path.join(ROOT, "js", "sound_data.js"), "utf8");
  const { SOUND_DATA, SOUND_LOOP_SECONDS } = new Function(src + "\nreturn { SOUND_DATA, SOUND_LOOP_SECONDS };")();
  assert.deepEqual(Object.keys(SOUND_DATA).sort(), SOUND_NAMES.slice().sort());
  for (const name of SOUND_NAMES) {
    const head = Buffer.from(SOUND_DATA[name].slice(0, 8), "base64");
    // MP3 프레임 동기(0xFFEx) 또는 ID3 꼬리표로 시작한다.
    const ok = (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) || head.subarray(0, 3).toString() === "ID3";
    assert.ok(ok, name);
    // snd/<이름>.mp3 와 같은 내용이다(pack_sounds.py 를 돌리지 않고 MP3 만 바꾸면 여기서 걸린다).
    const mp3 = fs.readFileSync(path.join(ROOT, "snd", name + ".mp3"));
    assert.equal(SOUND_DATA[name], mp3.toString("base64"), name);
  }
  assert.deepEqual(Object.keys(SOUND_LOOP_SECONDS).sort(), ["music_garden", "music_puzzle"]);
  for (const name of Object.keys(SOUND_LOOP_SECONDS)) {
    assert.ok(SOUND_LOOP_SECONDS[name] > 10 && SOUND_LOOP_SECONDS[name] < 20, name);
  }
});

test("index.html 과 build.sh 가 같은 스크립트를 같은 순서로 싣는다", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const fromHtml = Array.from(html.matchAll(/<script src="js\/([\w.]+)"><\/script>/g), (m) => m[1]);
  const sh = fs.readFileSync(path.join(ROOT, "..", "build.sh"), "utf8");
  const block = sh.slice(sh.indexOf("SCRIPTS=(") + "SCRIPTS=(".length);
  const fromBuild = block.slice(0, block.indexOf(")")).split(/\s+/).filter(Boolean);
  assert.deepEqual(fromBuild, fromHtml);
  // 소리 자료는 그것을 읽는 sfx.js 앞에, sfx.js 는 그것을 부르는 게임 코드 앞에 온다.
  assert.ok(fromHtml.indexOf("sound_data.js") < fromHtml.indexOf("sfx.js"));
  assert.ok(fromHtml.indexOf("sfx.js") < fromHtml.indexOf("daisygame.js"));
});
