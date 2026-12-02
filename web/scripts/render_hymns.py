"""Render hymn accompaniments from content/hymns/<id>.json (made by import_openhymnal.py).

Output per hymn in $MEDIA_DIR/songs/<id>/, same layout as render_demo_mr.py:
  mr_src.wav       organ-style accompaniment: the hymnal's alto, tenor and bass lines.
                   The marked intro is played with the melody, the way an organist gives the tune.
  guide_src.wav    melody (soprano) only
  alto/tenor/bass_src.wav   the real harmony parts, for part practice
  seed.json        catalog entry with syllable-timed lyrics for every verse

  python3 scripts/render_hymns.py [id ...]
"""
import json
import sys
from pathlib import Path

import numpy as np

from render_demo_mr import MEDIA, ROOT, SR, hz, place, tone, write_wav

HYMNS = ROOT / "content" / "hymns"
ORGAN = [(1, 1.0), (2, 0.42), (3, 0.16), (4, 0.07)]
PEDAL = [(1, 1.0), (2, 0.3)]
VOICE = [(1, 1.0), (2, 0.15)]
CREATOR = "기도방 찬송가"


def merged(notes):
    """Join tied notes of the same pitch into one sounding note."""
    out = []
    for t, d, midi, tie in notes:
        if out and out[-1][3] and out[-1][2] == midi and abs(out[-1][0] + out[-1][1] - t) < 1e-6:
            out[-1][1] += d
            out[-1][3] = tie
        else:
            out.append([t, d, midi, tie])
    return out


def render(h):
    q = h["qsec"]
    bar = h.get("bar") or 4.0
    length = h["length"]
    i0, i1 = h["intro"]
    breath = min(bar, 2.0) * q                 # organist's lift between intro / verses
    intro_dur = (i1 - i0) * q
    verse_dur = length * q
    n_verses = len(h["verses"])
    starts = [intro_dur + breath + v * (verse_dur + breath) for v in range(n_verses)]
    dur = starts[-1] + verse_dur + 2.5
    n = int(dur * SR) + SR
    mr = np.zeros(n)
    guide = np.zeros(n)
    stems = {k: np.zeros(n) for k in ("alto", "tenor", "bass")}
    voices = {k: merged(v) for k, v in h["voices"].items()}
    names = {"A": "alto", "T": "tenor", "B": "bass"}

    def organ(buf, t, d, midi, gain):
        place(buf, t, gain * tone(hz(midi), d * 0.97, ORGAN, attack=0.03, release=0.09))

    # intro: all four voices, in the accompaniment
    for v, notes in voices.items():
        for t, d, midi, _ in notes:
            if t >= i0 - 1e-6 and t < i1 - 1e-6:
                organ(mr, (t - i0) * q, min(d, i1 - t) * q, midi, 0.16 if v == "S" else 0.12)
                if v == "B":
                    place(mr, (t - i0) * q, 0.10 * tone(hz(midi - 12), min(d, i1 - t) * q * 0.97, PEDAL, attack=0.04, release=0.1))

    melody = []
    parts = {k: [] for k in stems}
    for vs in starts:
        for v, notes in voices.items():
            for t, d, midi, _ in notes:
                at, dd = vs + t * q, d * q
                if v == "S":
                    place(guide, at, 0.30 * tone(hz(midi), dd * 0.97, VOICE, attack=0.02, release=0.06))
                    melody.append({"t": round(at, 3), "d": round(dd, 3), "midi": midi})
                else:
                    organ(mr, at, dd, midi, 0.13)
                    if v == "B":
                        place(mr, at, 0.10 * tone(hz(midi - 12), dd * 0.97, PEDAL, attack=0.04, release=0.1))
                    place(stems[names[v]], at, 0.30 * tone(hz(midi), dd * 0.97, VOICE, attack=0.02, release=0.06))
                    parts[names[v]].append({"t": round(at, 3), "d": round(dd, 3), "midi": midi})

    # lyrics: syllable times come straight from the melody notes each syllable is sung on
    S = h["voices"]["S"]
    lyrics = []
    for vs, lines in zip(starts, h["verses"]):
        for line in lines:
            syl = []
            for text, space, a, b in line:
                st = vs + S[a][0] * q
                en = vs + (S[b][0] + S[b][1]) * q
                syl.append({"text": text, "space": bool(space), "start": round(st, 3), "end": round(en, 3)})
            lyrics.append({"start": syl[0]["start"], "end": syl[-1]["end"], "syllables": syl})

    peak = max(np.abs(mr).max(), np.abs(guide).max(), *(np.abs(x).max() for x in stems.values()), 1e-9)
    stems = {k: v / peak * 0.9 for k, v in stems.items()}
    return mr / peak * 0.9, guide / peak * 0.9, stems, lyrics, melody, parts, round(dur, 3)


def main():
    only = set(sys.argv[1:])
    for path in sorted(HYMNS.glob("*.json")):
        if path.name.startswith("_"):
            continue
        h = json.loads(path.read_text(encoding="utf-8"))
        if only and h["id"] not in only:
            continue
        mr, guide, stems, lyrics, melody, parts, dur = render(h)
        out = MEDIA / "songs" / h["id"]
        out.mkdir(parents=True, exist_ok=True)
        write_wav(out / "mr_src.wav", mr)
        write_wav(out / "guide_src.wav", guide)
        for name, sig in stems.items():
            write_wav(out / f"{name}_src.wav", sig)
        credit = " · ".join(c.rstrip(".") for c in h["credits"])
        seed = {
            "id": h["id"], "title": h["title"], "creatorName": CREATOR, "rights": "pd", "lang": "en",
            "source": f"{credit} · Open Hymnal Project · 퍼블릭 도메인",
            "durationSec": dur, "lyrics": lyrics, "melody": melody, "parts": parts, "doPc": h["doPc"],
            "example": False, "titles": {"ko": h["ko"]},
        }
        (out / "seed.json").write_text(json.dumps(seed, ensure_ascii=False), encoding="utf-8")
        print(f"rendered {h['id']}: {dur:.0f}s, {len(h['verses'])} verses, {len(lyrics)} lines")


if __name__ == "__main__":
    main()
