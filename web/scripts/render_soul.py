"""Soul arrangements of hymns: same public-domain melody and words, a different band.

Reads content/hymns/<id>.json (made by import_openhymnal.py) and writes a second catalog
entry "<id>-soul" to $MEDIA_DIR/songs/<id>-soul/ in the layout make_keys.ts expects:
  mr_src.wav     electric piano, bass, drums and a soft organ pad (no melody after the intro)
  guide_src.wav  melody only
  seed.json      catalog entry; lyric timing follows the (slightly slower) soul tempo

The chords are read off the hymnal's own four-part harmony, half a bar at a time, then
coloured with the 7th and 9th of the key where they do not rub against the melody.
Only 4/4 hymns are supported.

  python3 scripts/render_soul.py [id ...]      default: the hymns listed in SOUL
"""
import json
import sys

import numpy as np

from render_demo_mr import MEDIA, ROOT, SR, hz, place, tone, write_wav

HYMNS = ROOT / "content" / "hymns"
SOUL = ["what-a-friend", "it-is-well", "jesus-loves-me"]
CREATOR = "기도방 찬송가"
SLOWER = 1.12          # soul sits a little behind the hymnal tempo
SWING = 0.58           # where the off 16th falls inside an 8th (0.5 = straight)
MAJOR = [0, 2, 4, 5, 7, 9, 11]
RNG = np.random.default_rng(7)


# ---------- instruments ----------

def rhodes(midi, dur, vel=1.0):
    """Electric piano: a bell-like tine on top of a mellow body, with slow tremolo."""
    f = hz(midi)
    n = max(1, int((dur + 0.35) * SR))
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * f * t + 0.9 * vel * np.exp(-t / 0.35) * np.sin(2 * np.pi * f * t))
    tine = 0.22 * vel * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t / 0.06)
    env = np.exp(-t / (1.6 if midi < 60 else 1.1))
    env[: int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR))
    rel = int(0.3 * SR)
    hold = max(0, n - rel)
    env[hold:] *= np.linspace(1, 0, n - hold)
    trem = 1 - 0.12 * (0.5 + 0.5 * np.sin(2 * np.pi * 4.6 * t))
    return (body + tine) * env * trem * vel


def bass_note(midi, dur, vel=1.0):
    f = hz(midi)
    n = max(1, int(dur * SR))
    t = np.arange(n) / SR
    w = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.18) + 0.12 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t / 0.08)
    env = np.exp(-t / 0.9)
    a = int(0.006 * SR)
    env[:a] *= np.linspace(0, 1, a)
    r = min(n, int(0.04 * SR))
    env[n - r:] *= np.linspace(1, 0, r)
    return w * env * vel


def kick(vel=1.0):
    n = int(0.28 * SR)
    t = np.arange(n) / SR
    f = 46 + 90 * np.exp(-t / 0.03)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.11) * vel


def _noise(n, lo):
    """White noise with the lows taken out (first difference repeated `lo` times)."""
    x = RNG.standard_normal(n + lo)
    for _ in range(lo):
        x = np.diff(x)
    return x / (np.abs(x).max() + 1e-9)


def snare(vel=1.0):
    n = int(0.22 * SR)
    t = np.arange(n) / SR
    return (0.7 * _noise(n, 1) * np.exp(-t / 0.07) + 0.5 * np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.05)) * vel


def hat(vel=1.0, open_=False):
    n = int((0.16 if open_ else 0.045) * SR)
    t = np.arange(n) / SR
    return _noise(n, 3) * np.exp(-t / (0.06 if open_ else 0.014)) * vel


# ---------- harmony ----------

def downbeat_offset(h):
    """Length of the pickup: the shift that puts the longest notes on beat 1."""
    bar = h["bar"]
    best = (0.0, -1.0)
    for k in range(int(bar * 2)):
        o = k / 2
        score = sum(d for v in ("S", "B") for t, d, *_ in h["voices"][v] if abs((t - o) % bar) < 1e-6)
        if score > best[1] + 1e-9:
            best = (o, score)
    return best[0]


def chords_of(h, off):
    """One chord per half bar: [(start, dur, root_pc, [pitch classes], bass_pc)] in quarter notes."""
    bar, length, do = h["bar"], h["length"], h["doPc"]
    half = bar / 2
    out = []
    t = off - bar if off > 1e-6 else 0.0
    while t < length - 1e-6:
        a, b = max(t, 0.0), min(t + half, length)
        w = {}
        low = None
        for v, notes in h["voices"].items():
            for nt, nd, midi, _ in notes:
                ov = min(b, nt + nd) - max(a, nt)
                if ov > 1e-6:
                    w[midi % 12] = w.get(midi % 12, 0) + ov * (1.5 if v == "B" else 1.0)
                    if v == "B" and (low is None or nt < low[0]):
                        low = (nt, midi % 12)
        if b - a > 1e-6 and w:
            def fit(root):
                third = max(w.get((root + 4) % 12, 0), w.get((root + 3) % 12, 0))
                return w.get(root, 0) * 1.2 + third + w.get((root + 7) % 12, 0) * 0.8
            root = max(w, key=fit)
            if low and fit(low[1]) >= 0.7 * fit(root):     # when it is close, trust the bass
                root = low[1]
            minor = w.get((root + 3) % 12, 0) > w.get((root + 4) % 12, 0)
            dim = minor and w.get((root + 6) % 12, 0) > w.get((root + 7) % 12, 0)
            pcs = [root, (root + (3 if minor else 4)) % 12, (root + (6 if dim else 7)) % 12]
            deg = (root - do) % 12
            mel = {m % 12 for nt, nd, m, _ in h["voices"]["S"] if min(b, nt + nd) - max(a, nt) > 1e-6}
            if deg in MAJOR:
                i = MAJOR.index(deg)
                seventh = (do + MAJOR[(i + 6) % 7]) % 12
                ninth = (do + MAJOR[(i + 1) % 7]) % 12
                # a major 7th under a melody on the root is a semitone rub: leave it out there
                if not ((seventh - root) % 12 == 11 and root in mel) and not dim:
                    pcs.append(seventh)
                if (ninth - root) % 12 == 2 and not dim and (root + (3 if minor else 4)) % 12 not in mel:
                    pcs.append(ninth)
            out.append((a, b - a, root, pcs, low[1] if low else root))
        t += half
    return out


def voicing(pcs, top):
    """Close voicing under `top`, root left to the bass."""
    notes = []
    for pc in pcs[1:] + pcs[:1]:
        m = top - ((top - pc) % 12)
        while m in notes or m > top:
            m -= 12
        if m >= 52:
            notes.append(m)
    return sorted(set(notes))[-4:]


# ---------- arrangement ----------

def render(h):
    assert abs(h["bar"] - 4.0) < 1e-6, "soul arrangement supports 4/4 only"
    q = h["qsec"] * SLOWER
    bar, length = h["bar"], h["length"]
    off = downbeat_offset(h)
    ch = chords_of(h, off)
    i0, i1 = h["intro"]
    breath = bar * q                      # one bar of groove between verses
    intro_dur = (i1 - i0) * q
    n_verses = len(h["verses"])
    starts = [intro_dur + breath + v * (length * q + breath) for v in range(n_verses)]
    dur = starts[-1] + length * q + 4.0
    n = int(dur * SR) + SR
    keys, low, drums, pad, guide = (np.zeros(n) for _ in range(5))
    S = h["voices"]["S"]

    def sw(t):
        """Swing the off 16ths (t in quarter notes)."""
        e = np.floor(t * 2) / 2
        frac = (t - e) * 2
        return e + (SWING if abs(frac - 0.5) < 1e-6 else frac) / 2

    def comp(at, a, d, root, pcs, bass_pc, level, nxt, busy):
        top = 67 if (root - h["doPc"]) % 12 in (0, 5, 7) else 65
        v = voicing(pcs, top)
        def hit(t, length_q, vel):
            for j, m in enumerate(v):
                place(keys, at + sw(t) * q + j * 0.006, 0.15 * level * rhodes(m, length_q * q, vel))
        hit(a, min(d, 1.4), 0.9)
        if d >= 2 - 1e-6:
            hit(a + 1.5, 0.5, 0.6)       # the push on the "and"
            if busy:
                hit(a + 0.75, 0.25, 0.4)
        for m in v[:3]:                   # organ pad under everything, very soft
            place(pad, at + a * q, 0.035 * level * tone(hz(m), d * q, [(1, 1.0), (2, 0.5), (3, 0.25)], attack=0.12, release=0.2))
        r = 36 + (bass_pc - 36) % 12
        if r > 47:
            r -= 12
        place(low, at + a * q, 0.17 * bass_note(r, min(d, 1.25) * q))
        if d >= 2 - 1e-6:
            place(low, at + sw(a + 1.5) * q, 0.11 * bass_note(r + 12 if r < 41 else r + 7, 0.3 * q, 0.8))
            if nxt is not None:           # walk into the next root from a step below
                nr = 36 + (nxt - 36) % 12
                if nr > 47:
                    nr -= 12
                place(low, at + sw(a + 1.75) * q, 0.12 * bass_note(nr - 1 if nr != r else r, 0.22 * q, 0.7))

    def groove(at, a, level, fill=False):
        """One bar of drums starting at quarter-note position a."""
        for b in (0, 2.5):
            place(drums, at + (a + b) * q, 0.30 * level * kick())
        if level > 0.7:
            place(drums, at + sw(a + 3.75) * q, 0.17 * level * kick(0.7))
        for b in (1, 3):
            place(drums, at + (a + b) * q, 0.30 * level * snare())
        for k in range(16):
            t = a + k / 4
            vel = (0.5 if k % 4 == 0 else 0.34 if k % 2 == 0 else 0.14) * level
            if k % 2 == 0 or level > 0.7:
                place(drums, at + sw(t) * q, 0.30 * vel * hat(1.0, open_=(k == 14 and fill)))
        if fill:
            for k, v in ((13, 0.5), (14, 0.7), (15, 0.9)):
                place(drums, at + sw(a + k / 4) * q, 0.2 * v * level * snare())

    # intro: electric piano alone plays the tune over its chords, hats come in half way
    for t, d, midi, _ in S:
        if i0 - 1e-6 <= t < i1 - 1e-6:
            place(keys, (t - i0) * q, 0.24 * rhodes(midi + 12 if midi < 64 else midi, min(d, i1 - t) * q, 0.9))
    for idx, (a, d, root, pcs, bpc) in enumerate(ch):
        if a >= i0 - 1e-6:
            comp(-i0 * q, a, d, root, pcs, bpc, 0.75, None, False)
    place(drums, intro_dur - 0.5 * q, 0.2 * snare(0.6))
    # the bar between intro/verses keeps the last chord and the groove going
    tonic = (0.0, bar, h["doPc"], [h["doPc"], (h["doPc"] + 4) % 12, (h["doPc"] + 7) % 12, (h["doPc"] + 2) % 12], h["doPc"])

    melody = []
    for vi, vs in enumerate(starts):
        last = vi == n_verses - 1
        level = 0.8 if vi == 0 else 1.0 if not last else 1.1
        gap = vs - breath
        comp(gap, 0, 2, *tonic[2:], level, tonic[4], False)
        comp(gap, 2, 2, *tonic[2:], level, ch[0][4], False)
        groove(gap, 0, level * 0.9, fill=True)
        for idx, (a, d, root, pcs, bpc) in enumerate(ch):
            nxt = ch[idx + 1][4] if idx + 1 < len(ch) else h["doPc"]
            comp(vs, a, d, root, pcs, bpc, level, nxt, busy=vi > 0)
        nbars = int(np.ceil((length - off) / bar - 1e-6))
        if off > 1e-6:                    # pickup: just hats
            for k in range(int(off * 2)):
                place(drums, vs + k / 2 * q, 0.05 * hat())
        for b in range(nbars):
            a = off + b * bar
            if a + bar <= length + 1e-6:
                groove(vs, a, level, fill=(b % 4 == 3))
            else:                          # short last bar (hymn began with a pickup)
                place(drums, vs + a * q, 0.28 * level * kick())
        for t, d, midi, _ in S:
            place(guide, vs + t * q, 0.30 * tone(hz(midi), d * q * 0.97, [(1, 1.0), (2, 0.15)], attack=0.02, release=0.06))
            melody.append({"t": round(vs + t * q, 3), "d": round(d * q, 3), "midi": midi})

    # ending: let the home chord ring
    end = starts[-1] + length * q
    for j, m in enumerate(voicing(tonic[3], 67)):
        place(keys, end + j * 0.03, 0.16 * rhodes(m, 3.0, 0.8))
    place(low, end, 0.17 * bass_note(36 + (h["doPc"] - 36) % 12, 3.0))
    place(drums, end, 0.28 * kick())
    place(drums, end, 0.08 * hat(1.0, open_=True))

    lyrics = []
    for vs, lines in zip(starts, h["verses"]):
        for line in lines:
            syl = [{"text": text, "space": bool(space), "start": round(vs + S[a][0] * q, 3), "end": round(vs + (S[b][0] + S[b][1]) * q, 3)}
                   for text, space, a, b in line]
            lyrics.append({"start": syl[0]["start"], "end": syl[-1]["end"], "syllables": syl})

    mr = np.tanh(1.4 * (keys + low + drums + pad)) / np.tanh(1.4)   # gentle glue
    peak = max(np.abs(mr).max(), np.abs(guide).max(), 1e-9)
    return mr / peak * 0.9, guide / peak * 0.9, lyrics, melody, round(dur, 3), off, ch


def main():
    ids = sys.argv[1:] or SOUL
    for hid in ids:
        h = json.loads((HYMNS / f"{hid}.json").read_text(encoding="utf-8"))
        mr, guide, lyrics, melody, dur, off, ch = render(h)
        sid = f"{hid}-soul"
        out = MEDIA / "songs" / sid
        out.mkdir(parents=True, exist_ok=True)
        write_wav(out / "mr_src.wav", mr)
        write_wav(out / "guide_src.wav", guide)
        credit = " · ".join(c.rstrip(".") for c in h["credits"])
        seed = {
            "id": sid, "title": f"{h['title']} (Soul)", "creatorName": CREATOR, "rights": "pd", "lang": "en",
            "source": f"{credit} · Open Hymnal Project · 퍼블릭 도메인 · 소울 편곡: 기도방",
            "durationSec": dur, "lyrics": lyrics, "melody": melody, "parts": {}, "doPc": h["doPc"],
            "example": False, "titles": {"ko": f"{h['ko']} (소울)"},
        }
        (out / "seed.json").write_text(json.dumps(seed, ensure_ascii=False), encoding="utf-8")
        print(f"rendered {sid}: {dur:.0f}s, pickup {off}, {len(ch)} chords, {len(lyrics)} lines")


if __name__ == "__main__":
    main()
