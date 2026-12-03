#!/usr/bin/env python3
"""gamemaker '데이지 퍼즐' 묶음의 소리를 게임에 넣는다.

    python3 util/pack_sounds.py [WAV 폴더]

WAV 폴더(gamemaker 의 `python tools/make_daisy_pack.py <프로젝트> --export <폴더>` 가 만든 <폴더>/snd)를 주면
그 안의 daisy_*.wav 를 snd/<이름>.mp3 로 바꾸고(ffmpeg 필요, 모노 22050Hz 48kbps), 배경 음악의 정확한
한 바퀴 길이를 snd/loops.json 에 적는다. MP3 는 인코더가 앞뒤에 무음을 덧붙여 길이가 조금 달라지므로,
끊김 없이 되풀이하려면 원본 WAV 의 표본 수로 잰 길이가 따로 필요하다.

폴더를 주지 않으면 변환은 건너뛰고 지금 있는 snd/*.mp3 와 loops.json 으로 js/sound_data.js 만 다시 만든다.
sound_data.js 는 만들어진 파일이다. 손으로 고치지 말 것.
"""
import base64
import json
import pathlib
import subprocess
import sys
import wave

ROOT = pathlib.Path(__file__).resolve().parent.parent   # daisygame/
SND = ROOT / "snd"
OUT = ROOT / "js" / "sound_data.js"
PREFIX = "daisy_"
LINE = 120                                              # base64 한 줄의 글자 수(diff 가 읽히도록 자른다)


def convert(wav_dir):
    """WAV → MP3. 음악(이름이 music_ 으로 시작)은 한 바퀴 길이도 잰다."""
    SND.mkdir(exist_ok=True)
    loops = {}
    wavs = sorted(pathlib.Path(wav_dir).glob(PREFIX + "*.wav"))
    if not wavs:
        sys.exit(f"pack_sounds: {wav_dir} 에 {PREFIX}*.wav 가 없습니다")
    for src in wavs:
        name = src.stem[len(PREFIX):]
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(src), "-ac", "1", "-ar", "22050",
                        "-c:a", "libmp3lame", "-b:a", "48k", "-map_metadata", "-1", "-fflags", "+bitexact",
                        str(SND / f"{name}.mp3")], check=True)
        if name.startswith("music_"):
            with wave.open(str(src), "rb") as w:
                loops[name] = round(w.getnframes() / w.getframerate(), 4)
    (SND / "loops.json").write_text(json.dumps(loops, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return len(wavs)


def write_js():
    """snd/*.mp3 를 base64 로 담은 js/sound_data.js 를 쓴다. 이름 순서라 다시 만들어도 같은 파일이 나온다."""
    loops = json.loads((SND / "loops.json").read_text(encoding="utf-8"))
    out = ["// 만들어진 파일: python3 util/pack_sounds.py 가 snd/*.mp3 에서 만든다. 손으로 고치지 말 것.",
           "// 소리는 gamemaker 의 '데이지 퍼즐' 기본 에셋 묶음(core/packs/daisy.py)이 합성한 것이다.",
           "const SOUND_DATA = {"]
    total = 0
    for mp3 in sorted(SND.glob("*.mp3")):
        b64 = base64.b64encode(mp3.read_bytes()).decode("ascii")
        total += len(b64)
        chunks = [b64[i:i + LINE] for i in range(0, len(b64), LINE)]
        out.append(f"  {mp3.stem}:")
        out.append(" +\n".join(f'    "{c}"' for c in chunks) + ",")
    out.append("};")
    out.append("// 배경 음악 한 바퀴의 정확한 길이(초). 원본 WAV 의 표본 수에서 구했다.")
    out.append("const SOUND_LOOP_SECONDS = " + json.dumps(loops, sort_keys=True) + ";")
    OUT.write_text("\n".join(out) + "\n", encoding="utf-8")
    return total


def main(argv):
    if len(argv) > 1:
        print(f"[pack_sounds] MP3 {convert(argv[1])}개 변환")
    print(f"[pack_sounds] {OUT.relative_to(ROOT)} 작성 (base64 {write_js()} 글자)")


if __name__ == "__main__":
    main(sys.argv)
