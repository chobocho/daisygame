// 100-level puzzle progression. Pure config + a tiny localStorage-backed
// progress tracker. Loaded before daisygame.js / game_engine.js.

class Puzzle {
    static MAX_LEVEL = 100;
    static STORAGE_KEY = 'DaisyPuzzle';

    // 단계별 목표 점수. 손으로 고치지 않는다: `node util/puzzle_sim.js --tune` 이 초보 봇의 점수 분포에서 계산한다.
    // 초보 봇(0.7~1.3초에 한 번 누르고, 한 번 돌려 맞는 수를 55% 확률로 알아봄)의 통과 확률이
    //   단계 1~25: 100%, 26~50: 80%, 51~75: 60%, 76~100: 40%
    // 가 되도록, 그 단계의 판 구성(꽃 수·색 수·시간)에서 봇이 낸 점수의 분위수를 목표로 삼았다.
    // TARGETS[level - 1] 이 그 단계의 목표다.
    static TARGETS = [
        57, 57, 57, 57, 57, 57, 57, 57, 57, 57,
        57, 57, 57, 57, 57, 57, 57, 57, 57, 57,
        63, 63, 63, 63, 63, 114, 114, 114, 114, 114,
        114, 114, 114, 114, 114, 114, 114, 114, 114, 114,
        125, 125, 125, 125, 125, 125, 125, 125, 125, 125,
        138, 138, 138, 138, 138, 138, 138, 138, 138, 138,
        148, 148, 148, 148, 148, 148, 148, 148, 148, 148,
        148, 148, 148, 148, 148, 167, 167, 167, 167, 167,
        191, 191, 191, 191, 191, 191, 191, 191, 191, 191,
        191, 191, 191, 191, 191, 191, 191, 191, 191, 191,
    ];

    // Returns the deterministic config for a level (clamped to [1, 100]).
    //   flowers: 3 → 7 in steps of 20 levels (꽃 둘인 판은 맞닿는 자리가 하나뿐이라 운에 너무 좌우돼 쓰지 않는다)
    //   colors:  4 → 7 in steps of 25 levels (난이도 구간마다 색이 하나씩 는다)
    //   time:    flat 60s for every level (snappy round, predictable pacing)
    //   target:  Puzzle.TARGETS (초보 봇의 통과 확률에 맞춘 표)
    static levelConfig(level) {
        const L = Math.max(1, Math.min(Puzzle.MAX_LEVEL, level | 0));
        return {
            level: L,
            flowers: Math.min(7, 3 + Math.floor((L - 1) / 20)),
            colors:  Math.min(7, 4 + Math.floor((L - 1) / 25)),
            timeSeconds: 60,
            target: Puzzle.TARGETS[L - 1],
        };
    }

    // 0..3 stars based on score / target ratio. 0 = failed.
    static starRating(score, target) {
        if (score < target) return 0;
        if (score < target * 1.5) return 1;
        if (score < target * 2) return 2;
        return 3;
    }
}

class PuzzleProgress {
    constructor() {
        this._unlocked = 1;
        this._best = {};
        this._load();
    }

    _load() {
        let raw;
        try { raw = localStorage.getItem(Puzzle.STORAGE_KEY); }
        catch (e) { return; }
        if (!raw) return;
        try {
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return;
            if (typeof parsed.unlocked === 'number') {
                this._unlocked = Math.max(1, Math.min(Puzzle.MAX_LEVEL, parsed.unlocked | 0));
            }
            if (parsed.best && typeof parsed.best === 'object') {
                for (const k of Object.keys(parsed.best)) {
                    const lv = +k;
                    const score = +parsed.best[k];
                    if (Number.isFinite(lv) && lv >= 1 && lv <= Puzzle.MAX_LEVEL && Number.isFinite(score)) {
                        this._best[lv] = score | 0;
                    }
                }
            }
        } catch (e) {
            // corrupt JSON — keep fresh defaults
        }
    }

    _persist() {
        try {
            localStorage.setItem(Puzzle.STORAGE_KEY, JSON.stringify({
                v: 1,
                unlocked: this._unlocked,
                best: this._best,
            }));
        } catch (e) {
            // best-effort
        }
    }

    unlocked() { return this._unlocked; }
    isUnlocked(level) { return level >= 1 && level <= this._unlocked; }
    bestScore(level) { return this._best[level] | 0; }
    stars(level) {
        const target = Puzzle.levelConfig(level).target;
        return Puzzle.starRating(this.bestScore(level), target);
    }

    recordResult(level, score) {
        if (level < 1 || level > Puzzle.MAX_LEVEL) return;
        const s = score | 0;
        const target = Puzzle.levelConfig(level).target;
        const cleared = s >= target;

        if (s > (this._best[level] | 0)) {
            this._best[level] = s;
        }
        if (cleared && level === this._unlocked && level < Puzzle.MAX_LEVEL) {
            this._unlocked = level + 1;
        }
        this._persist();
    }
}
