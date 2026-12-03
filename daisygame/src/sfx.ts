// 소리 관리자. gamemaker '데이지 퍼즐' 묶음의 효과음과 배경 음악(js/sound_data.js)을 재생한다.
//
// 효과음: 이름마다 <audio> 를 몇 개 만들어 두고 돌려 쓴다(풀). 같은 소리를 빠르게 연달아 내도
//         앞소리가 끊기지 않고 겹치며, 매번 새로 만들지 않아 GC 부담이 없다.
// 음악:   Web Audio 로 디코드해 표본 단위로 되풀이한다. MP3 는 인코더가 앞뒤에 무음을 덧붙이므로
//         <audio loop> 로 돌리면 한 바퀴마다 '틱' 하고 끊긴다. 첫 소리가 나는 표본을 찾아 거기서부터
//         원본 길이(SOUND_LOOP_SECONDS)만큼을 되풀이 구간으로 잡으면 이음매가 없다.
//         Web Audio 가 없는 브라우저에서는 <audio loop> 로 대신한다.
//
// DOM 이 없는 환경(단위 테스트의 일부)에서도 예외 없이 조용히 넘어가야 한다.

interface SfxPool {
  els: HTMLAudioElement[];
  next: number;       // 다음에 쓸 <audio> 의 번호(돌려 쓴다)
  last: number;       // 마지막으로 낸 시각(ms)
}

interface SfxLoop {
  buffer: AudioBuffer;
  start: number;      // 되풀이 구간의 시작(초): 첫 소리가 나는 곳
  end: number;        // 되풀이 구간의 끝(초)
}

// sync() 가 읽는 게임 상태. DaisyGame 이 그대로 맞는다.
interface SfxGameLike {
  isPlayMusic(): boolean;
  isPlayState(): boolean;
  isPauseState(): boolean;
  mode(): number;
}

class Sfx {
  static readonly POOL_SIZE = 3;          // 한 소리를 동시에 겹쳐 낼 수 있는 수
  static readonly MIN_GAP_MS = 40;        // 같은 소리는 이 시간 안에 다시 내지 않는다(겹쳐 찢어지는 것 방지)
  static readonly SFX_VOLUME = 0.8;
  static readonly MUSIC_VOLUME = 0.32;    // 음악은 효과음 아래에 깔린다
  static readonly SILENCE = 0.01;         // 이보다 큰 첫 표본을 '소리가 시작되는 곳'으로 본다

  // 시계. 테스트에서 바꿔 끼운다.
  static now: () => number = () => Date.now();

  private static pools: Record<string, SfxPool> = {};
  private static ctx: AudioContext | null = null;
  private static gain: GainNode | null = null;
  private static loops: Record<string, SfxLoop | "loading" | "failed"> = {};
  private static source: AudioBufferSourceNode | null = null;
  private static fallback: HTMLAudioElement | null = null;   // Web Audio 가 없을 때의 음악
  private static track: string | null = null;                // 지금 걸려 있는 곡
  private static playing = false;                            // 곡이 흐르는 중인가(멈춤이면 false)

  static has(name: string): boolean {
    return typeof SOUND_DATA !== "undefined" && typeof SOUND_DATA[name] === "string";
  }

  private static uri(name: string): string {
    return "data:audio/mpeg;base64," + SOUND_DATA[name];
  }

  // 효과음 한 번. 냈으면 true. 소리가 없거나, 방금 낸 소리거나, Audio 가 없으면 false.
  static play(name: string, volume: number = 1): boolean {
    if (!Sfx.has(name) || typeof Audio === "undefined") return false;
    const now = Sfx.now();
    let pool = Sfx.pools[name];
    if (!pool) {
      pool = Sfx.pools[name] = { els: [], next: 0, last: -Infinity };
    }
    if (now - pool.last < Sfx.MIN_GAP_MS) return false;
    pool.last = now;
    let el = pool.els[pool.next];
    if (!el) {
      el = pool.els[pool.next] = new Audio(Sfx.uri(name));   // 처음 쓸 때 만든다(안 쓰는 소리는 디코드하지 않는다)
    }
    pool.next = (pool.next + 1) % Sfx.POOL_SIZE;
    try {
      el.volume = Math.max(0, Math.min(1, volume * Sfx.SFX_VOLUME));
      el.currentTime = 0;
      const p = el.play();
      // 사용자 입력 전에는 브라우저가 재생을 막는다. 그 거절은 조용히 넘긴다.
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch (e) {
      return false;
    }
    return true;
  }

  // 사용자 입력(키, 누름, 터치) 처리기 안에서 부른다. 브라우저는 입력 안에서만 소리 장치를 열어 준다.
  static unlock(): void {
    const ctx = Sfx.context();
    if (ctx && ctx.state === "suspended" && Sfx.playing) {
      ctx.resume().catch(() => {});
    }
  }

  // 매 틱 부른다. 게임 상태에 맞는 음악이 흐르게 한다:
  //   플레이 중 → 방식에 맞는 곡, 멈춤 → 그 자리에서 멈춤, 그 밖(처음 화면·끝) → 끔.
  static sync(game: SfxGameLike): void {
    if (!game.isPlayMusic()) {
      Sfx.music(null);
    } else if (game.isPlayState()) {
      Sfx.music(game.mode() === 1 ? "music_puzzle" : "music_garden");
    } else if (game.isPauseState()) {
      Sfx.pauseMusic();
    } else {
      Sfx.music(null);
    }
  }

  // track 을 처음부터 되풀이해 튼다. 이미 그 곡이면 그대로 두고(멈춰 있었으면 이어서), null 이면 끈다.
  static music(track: string | null): void {
    if (track !== null && !Sfx.has(track)) track = null;
    if (track === Sfx.track) {
      if (track !== null && !Sfx.playing) Sfx.resumeMusic();
      return;
    }
    Sfx.stopMusic();
    Sfx.track = track;
    if (track !== null) Sfx.startMusic(track);
  }

  static pauseMusic(): void {
    if (!Sfx.playing) return;
    Sfx.playing = false;
    if (Sfx.fallback) {
      Sfx.fallback.pause();
    } else if (Sfx.ctx && Sfx.ctx.state === "running") {
      Sfx.ctx.suspend().catch(() => {});      // 장치를 재우면 곡의 위치가 그대로 남는다
    }
  }

  static currentTrack(): string | null {
    return Sfx.track;
  }

  static isMusicPlaying(): boolean {
    return Sfx.playing;
  }

  // 테스트용: 만들어 둔 것을 모두 버린다.
  static reset(): void {
    Sfx.stopMusic();
    Sfx.pools = {};
    Sfx.loops = {};
    Sfx.ctx = null;
    Sfx.gain = null;
    Sfx.track = null;
  }

  private static resumeMusic(): void {
    Sfx.playing = true;
    if (Sfx.fallback) {
      const p = Sfx.fallback.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } else if (Sfx.ctx && Sfx.ctx.state === "suspended") {
      Sfx.ctx.resume().catch(() => {});
    }
  }

  private static stopMusic(): void {
    if (Sfx.source) {
      try { Sfx.source.stop(); } catch (e) { /* 아직 시작하지 않은 소스 */ }
      Sfx.source.disconnect();
      Sfx.source = null;
    }
    if (Sfx.fallback) {
      Sfx.fallback.pause();
      Sfx.fallback = null;
    }
    Sfx.playing = false;
  }

  private static context(): AudioContext | null {
    if (Sfx.ctx) return Sfx.ctx;
    const Ctor: typeof AudioContext | undefined =
      typeof AudioContext !== "undefined" ? AudioContext
        : (typeof window !== "undefined" ? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext : undefined);
    if (!Ctor) return null;
    try {
      Sfx.ctx = new Ctor();
      Sfx.gain = Sfx.ctx.createGain();
      Sfx.gain.gain.value = Sfx.MUSIC_VOLUME;
      Sfx.gain.connect(Sfx.ctx.destination);
    } catch (e) {
      Sfx.ctx = null;
    }
    return Sfx.ctx;
  }

  private static startMusic(track: string): void {
    Sfx.playing = true;
    const ctx = Sfx.context();
    if (!ctx) {
      // Web Audio 없음: 이음매에서 조금 끊기지만 음악은 나온다.
      if (typeof Audio === "undefined") return;
      const el = new Audio(Sfx.uri(track));
      el.loop = true;
      el.volume = Sfx.MUSIC_VOLUME;
      Sfx.fallback = el;
      const p = el.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
      return;
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const ready = Sfx.loops[track];
    if (ready && typeof ready === "object") {
      Sfx.startSource(ctx, ready);
    } else if (!ready) {
      Sfx.loops[track] = "loading";
      const done = (buffer: AudioBuffer) => {
        const loop = Sfx.loopOf(buffer, SOUND_LOOP_SECONDS[track]);
        Sfx.loops[track] = loop;
        // 디코드하는 동안 곡이 바뀌거나 꺼졌으면 틀지 않는다.
        if (Sfx.track === track && Sfx.source === null) Sfx.startSource(ctx, loop);
      };
      const fail = () => { Sfx.loops[track] = "failed"; };
      try {
        // 콜백 꼴은 옛 Safari 에서도 된다. 새 브라우저가 돌려주는 Promise 의 거절은 fail 이 이미 받았다.
        const p = ctx.decodeAudioData(Sfx.bytes(SOUND_DATA[track]), done, fail);
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (e) {
        fail();
      }
    }
  }

  private static startSource(ctx: AudioContext, loop: SfxLoop): void {
    const src = ctx.createBufferSource();
    src.buffer = loop.buffer;
    src.loop = true;
    src.loopStart = loop.start;
    src.loopEnd = loop.end;
    src.connect(Sfx.gain as GainNode);
    src.start(0, loop.start);
    Sfx.source = src;
  }

  // 되풀이 구간: 첫 소리가 나는 표본에서 원본 길이만큼. O(앞쪽 무음 길이)로, 보통 천 표본 남짓만 본다.
  static loopOf(buffer: AudioBuffer, seconds: number | undefined): SfxLoop {
    const data = buffer.getChannelData(0);
    let first = 0;
    while (first < data.length && Math.abs(data[first]) <= Sfx.SILENCE) first++;
    if (first >= data.length) first = 0;                       // 통째로 무음이면 처음부터
    const start = first / buffer.sampleRate;
    const end = seconds && seconds > 0 ? Math.min(buffer.duration, start + seconds) : buffer.duration;
    return { buffer, start, end };
  }

  // base64 → 바이트. atob 는 한 글자가 한 바이트인 문자열을 준다.
  static bytes(b64: string): ArrayBuffer {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
}
