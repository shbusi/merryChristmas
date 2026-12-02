"""Render demo MR (backing track) + guide melody stems from content/scores/*.txt.

Output per song in $MEDIA_DIR/songs/<id>/ (default web/.data/media):
  mr_src.wav     chords + bass + arpeggio (no melody)
  guide_src.wav  melody only (the app can mix it in or mute it)
  seed.json      title/creator/rights + syllable-timed lyrics

Then `scripts/make_keys.ts` normalizes loudness, renders 13 keys (-6..+6)
with ffmpeg + Rubber Band, and registers the songs in the catalog.

Score line format:  lyrics | melody notes | chords
  notes:  G4/3  (pitch+octave / length in units), join notes of one syllable with +
  chords: C/6 Am/4 G7/2  (root[m|7] / length in units)
Header: bpm (units per minute), bar (units per bar, used for the count-in),
beat (units per accompaniment pulse).
"""
import json
import os
import re
import sys
import wave
from pathlib import Path

import numpy as np

SR = 44100
ROOT = Path(__file__).resolve().parent.parent
SCORES = ROOT / "content" / "scores"
MEDIA = Path(os.environ.get("MEDIA_DIR", ROOT / ".data" / "media"))
NOTE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
HANGUL_END = re.compile(r"[가-힣]$")


def parse_note(tok: str):
    m = re.fullmatch(r"([A-G])([#b]?)(\d)/(\d*\.?\d+)", tok)
    if not m:
        raise ValueError(f"bad note {tok!r}")
    acc = {"#": 1, "b": -1, "": 0}[m[2]]
    return 12 * (int(m[3]) + 1) + NOTE[m[1]] + acc, float(m[4])


def parse_chord(tok: str):
    m = re.fullmatch(r"([A-G])([#b]?)(m|7)?/(\d*\.?\d+)", tok)
    if not m:
        raise ValueError(f"bad chord {tok!r}")
    root = NOTE[m[1]] + {"#": 1, "b": -1, "": 0}[m[2]]
    ivs = {"m": [0, 3, 7], "7": [0, 4, 7, 10], None: [0, 4, 7]}[m[3]]
    return root, ivs, float(m[4])


def syllables(lyric: str):
    out = []
    for word in lyric.split():
        parts = word.split("-")
        for j, p in enumerate(parts):
            last = j == len(parts) - 1
            text = p + ("-" if not last and not HANGUL_END.search(p) else "")
            out.append({"text": text, "space": last})
    return out


def parse_score(path: Path):
    head, body = path.read_text(encoding="utf-8").split("---", 1)
    meta = {}
    for ln in head.strip().splitlines():
        k, v = ln.split(":", 1)
        meta[k.strip()] = v.strip()
    lines = []
    for i, row in enumerate(r for r in body.strip().splitlines() if r.strip()):
        lyr, mel, ch = (s.strip() for s in row.split("|"))
        syl = syllables(lyr)
        groups = [[parse_note(t) for t in g.split("+")] for g in mel.split()]
        chords = [parse_chord(t) for t in ch.split()]
        if len(groups) != len(syl):
            raise ValueError(f"{path.name} line {i+1}: {len(syl)} syllables vs {len(groups)} note groups")
        n_units = sum(b for g in groups for _, b in g)
        c_units = sum(c[2] for c in chords)
        if abs(n_units - c_units) > 1e-6:
            raise ValueError(f"{path.name} line {i+1}: melody {n_units} units vs chords {c_units}")
        lines.append((syl, groups, chords))
    return meta, lines


def tone(freq, dur, harmonics, attack=0.015, release=0.08, decay=None):
    n = max(1, int(dur * SR))
    t = np.arange(n) / SR
    w = sum(a * np.sin(2 * np.pi * freq * h * t) for h, a in harmonics)
    env = np.ones(n)
    a = min(n, int(attack * SR))
    r = min(n - a, int(min(release, dur / 2) * SR))
    if a:
        env[:a] = np.linspace(0, 1, a)
    if r:
        env[n - r:] *= np.linspace(1, 0, r)
    if decay:
        env *= np.exp(-t / decay)
    return w * env


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def place(buf, start_s, sig):
    i = int(start_s * SR)
    buf[i:i + len(sig)] += sig[: max(0, len(buf) - i)]


def voice(root, ivs, lo, hi):
    notes = []
    for iv in ivs:
        m = root + iv
        while m < lo:
            m += 12
        while m > hi:
            m -= 12
        notes.append(m)
    return sorted(notes)


def render(meta, lines):
    unit = 60.0 / float(meta["bpm"])
    bar = float(meta["bar"])
    beat = float(meta["beat"])
    intro = bar * unit
    total_units = sum(c[2] for _, _, chords in lines for c in chords)
    dur = intro + total_units * unit + 2.5
    mr = np.zeros(int(dur * SR) + SR)
    guide = np.zeros_like(mr)

    organ = [(1, 1.0), (2, 0.35), (3, 0.12)]
    piano = [(1, 1.0), (2, 0.45), (3, 0.2), (4, 0.08)]
    bass = [(1, 1.0), (2, 0.25)]

    # count-in: first chord for one bar
    chord_seq = [(lines[0][2][0][0], lines[0][2][0][1], bar)]
    for _, _, chords in lines:
        chord_seq.extend(chords)

    t = 0.0
    timeline = []  # (start, end, root, ivs) for harmony parts
    for ci, (root, ivs, units) in enumerate(chord_seq):
        cd = units * unit
        timeline.append((t, t + cd, root, ivs))
        for m in voice(root, ivs, 55, 67):
            place(mr, t, 0.07 * tone(hz(m), cd, organ, attack=0.06, release=0.15))
        arp = voice(root, ivs, 60, 72)
        pulses = max(1, int(round(units / beat)))
        for p in range(pulses):
            pt = t + p * beat * unit
            if p * beat >= units:
                break
            place(mr, pt, 0.28 * tone(hz(root % 12 + 36), min(beat * unit, cd), bass, decay=0.9))
            place(mr, pt, 0.10 * tone(hz(arp[p % len(arp)]), beat * unit * 1.5, piano, decay=0.45))
        t += cd

    lyric_lines = []
    melody = []
    parts = {"alto": [], "tenor": [], "bass": []}
    stems = {k: np.zeros_like(mr) for k in parts}
    voice_tone = [(1, 1.0), (2, 0.15)]

    def chord_at(time):
        for (a, b, root, ivs) in timeline:
            if a <= time < b:
                return root, ivs
        return timeline[-1][2], timeline[-1][3]

    def below(target, root, ivs, lo, hi, avoid=()):
        # nearest chord tone under `target` (at least a third below), inside [lo, hi]
        cands = [r for r in range(lo, hi + 1) if (r - root) % 12 in [iv % 12 for iv in ivs] and r <= target - 3 and r % 12 not in avoid]
        return max(cands) if cands else None

    t = intro
    for syl, groups, _ in lines:
        out = []
        for s, g in zip(syl, groups):
            st = t
            for m, b in g:
                d = b * unit
                place(guide, t, 0.30 * tone(hz(m), d, voice_tone, attack=0.02, release=0.06))
                melody.append({"t": round(t, 3), "d": round(d, 3), "midi": m})
                root, ivs = chord_at(t + 1e-6)
                alto = below(m, root, ivs, 55, 69)
                tenor = below(alto if alto else m, root, ivs, 48, 64, avoid=() if alto is None else ())
                bass_n = next(r for r in range(40, 53) if (r - root) % 12 == 0)
                for name, nm in (("alto", alto), ("tenor", tenor)):
                    if nm is not None:
                        parts[name].append({"t": round(t, 3), "d": round(d, 3), "midi": nm})
                        place(stems[name], t, 0.30 * tone(hz(nm), d, voice_tone, attack=0.02, release=0.06))
                # bass changes only with the chord
                if not parts["bass"] or parts["bass"][-1]["midi"] != bass_n or parts["bass"][-1]["t"] + parts["bass"][-1]["d"] < t - 1e-3:
                    parts["bass"].append({"t": round(t, 3), "d": round(d, 3), "midi": bass_n})
                else:
                    parts["bass"][-1]["d"] = round(t + d - parts["bass"][-1]["t"], 3)
                t += d
            out.append({**s, "start": round(st, 3), "end": round(t, 3)})
        lyric_lines.append({"start": out[0]["start"], "end": out[-1]["end"], "syllables": out})

    for n in parts["bass"]:
        place(stems["bass"], n["t"], 0.34 * tone(hz(n["midi"]), n["d"], voice_tone, attack=0.03, release=0.08))
    peak = max(np.abs(mr).max(), np.abs(guide).max(), *(np.abs(x).max() for x in stems.values()), 1e-9)
    stems = {k: v / peak * 0.9 for k, v in stems.items()}
    return mr / peak * 0.9, guide / peak * 0.9, lyric_lines, round(dur, 3), melody, parts, stems


def write_wav(path: Path, sig):
    pcm = (np.clip(sig, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main():
    only = set(sys.argv[1:])
    for path in sorted(SCORES.glob("*.txt")):
        sid = path.stem
        if only and sid not in only:
            continue
        meta, lines = parse_score(path)
        mr, guide, lyric_lines, dur, melody, parts, stems = render(meta, lines)
        out = MEDIA / "songs" / sid
        out.mkdir(parents=True, exist_ok=True)
        write_wav(out / "mr_src.wav", mr)
        write_wav(out / "guide_src.wav", guide)
        for name, sig in stems.items():
            write_wav(out / f"{name}_src.wav", sig)
        seed = {
            "id": sid,
            "title": meta["title"],
            "creatorName": meta["creator"],
            "rights": meta["rights"],
            "lang": meta.get("lang", "en"),
            "source": meta.get("source", ""),
            "durationSec": dur,
            "lyrics": lyric_lines,
            "melody": melody,
            "parts": parts,
            "doPc": NOTE[meta.get("key", "C")[0]] + {"#": 1, "b": -1}.get(meta.get("key", "C")[1:2], 0),
            "example": meta["creator"].startswith("예시"),
        }
        (out / "seed.json").write_text(json.dumps(seed, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"rendered {sid}: {dur:.1f}s")


if __name__ == "__main__":
    main()
