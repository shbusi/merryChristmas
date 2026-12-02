"""Convert public-domain hymns from the Open Hymnal Project (ABC Plus, four-part) into content/hymns/<id>.json.

  python3 scripts/import_openhymnal.py <dir with .abc files> [id ...]

Each hymn keeps the real soprano / alto / tenor / bass lines, every verse aligned syllable by
syllable to the melody, and the hymnal's own intro marking. `scripts/render_hymns.py` turns the
JSON into audio + a catalog seed. Which hymns are imported, and under which id and Korean title,
is listed in content/hymns/_catalog.json.

Only tunes the source marks "copyright: public domain" are accepted.
"""
import json
import re
import sys
from fractions import Fraction as F
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "content" / "hymns"
MAX_VERSES = 5
PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
FIFTHS = {"C": 0, "G": 1, "D": 2, "A": 3, "E": 4, "B": 5, "F#": 6, "C#": 7, "F": -1, "Bb": -2, "Eb": -3, "Ab": -4, "Db": -5, "Gb": -6, "Cb": -7}
MODES = {"": 0, "maj": 0, "m": -3, "min": -3, "mix": -1, "dor": -2, "phr": -4, "lyd": 1, "loc": -5}
VOICES = {"S1V1": "S", "S1V2": "A", "S2V1": "T", "S2V2": "B"}
STAVES = {"S1": ("S", "A"), "S2": ("T", "B")}   # two-staff scores write each pair as chords
METERS = {"CM": [8, 6, 8, 6], "LM": [8, 8, 8, 8], "SM": [6, 6, 8, 6]}


class Skip(Exception):
    pass


def tunes_in(text: str):
    """Every tune in a file (files also carry short stubs of their neighbours, and sometimes two hymns)."""
    starts = [m.start() for m in re.finditer(r"^X:", text, re.M)]
    banner = re.compile(r"%%newpage\s*\n%{10,}")       # the next hymn's banner; a bare %%newpage is a page turn
    out = []
    for i, st in enumerate(starts):
        end = starts[i + 1] if i + 1 < len(starts) else len(text)
        m = banner.search(text, st, end)
        block = text[st: m.start() if m else end]
        if re.search(r"^T:", block, re.M) and "[V:" in block:
            out.append(block)
    return out


def key_info(k: str):
    m = re.match(r"\s*([A-G][#b]?)\s*([A-Za-z]*)", k)
    if not m:
        raise Skip(f"key {k!r}")
    mode = m[2].lower()[:3]
    mode = "m" if mode in ("m", "min") else mode
    if mode not in MODES:
        raise Skip(f"mode {k!r}")
    n = FIFTHS[m[1]] + MODES[mode]
    acc = {}
    for i, l in enumerate("FCGDAEB"[: max(0, n)]):
        acc[l] = 1
    for i, l in enumerate("BEADGCF"[: max(0, -n)]):
        acc[l] = -1
    tonic = (PC[m[1][0]] + {"#": 1, "b": -1}.get(m[1][1:], 0)) % 12
    do_pc = (tonic * 1 + {0: 0, -3: 3, -1: 5, -2: 10, -4: 8, 1: 7, -5: 1}[MODES[mode]]) % 12
    return acc, do_pc, m[1] + ("m" if MODES[mode] == -3 else "")


def length(num: str, slashes: str) -> F:
    n = F(int(num)) if num else F(1)
    if slashes:
        m = re.fullmatch(r"(/+)(\d*)", slashes)
        if m[2]:
            n /= int(m[2])
        else:
            n /= 2 ** len(m[1])
    return n


TOKEN = re.compile(
    r"(?P<intro>[§¶])|(?P<bar>:\||\|:|\|\]|\|\||\[\||\|)|(?P<tup>\((\d))|(?P<chord>\[(?P<inner>[^\]:|]+)\](?P<clen>\d*)(?P<csl>/+\d*)?)"
    r"|(?P<note>(?P<acc>\^{1,2}|_{1,2}|=)?(?P<l>[A-Ga-g])(?P<oct>[,']*)(?P<len>\d*)(?P<sl>/+\d*)?)"
    r"|(?P<rest>[zx](?P<rlen>\d*)(?P<rsl>/+\d*)?)|(?P<tie>-)|(?P<broken>[<>])|(?P<skip>[()\s~HTuv])|(?P<bad>.)"
)
NOTE_IN = re.compile(r"(\^{1,2}|_{1,2}|=)?([A-Ga-g])([,']*)(\d*)(/+\d*)?")


def clean_music(s: str):
    q = re.search(r"\[Q:\s*([\d/]+)\s*=\s*(\d+)", s)
    s = s.replace("!sintro!", "§").replace("!eintro!", "¶")
    s = re.sub(r"\[[A-Za-z]:[^\]]*\]", "", s)   # inline fields
    s = re.sub(r"![^!\n]*!", "", s)             # decorations
    s = re.sub(r'"[^"]*"', "", s)               # annotations / chord symbols
    s = re.sub(r"\{[^}]*\}", "", s)             # grace notes
    s = s.replace(".", "")
    s = re.sub(r"(?<![A-Ga-g,'])'", "", s)    # stray octave mark with no note before it
    return s, q


class Voice:
    def __init__(self, key_acc, unit, pick=max):
        self.key_acc, self.unit, self.pick = key_acc, unit, pick
        self.t = F(0)
        self.notes = []          # [t, d, midi, tied_to_next, line_no, bar_no]
        self.bar_acc = {}
        self.bar = 0
        self.tup = []
        self.intro = [None, None]

    def midi(self, acc, letter, octs):
        m = 60 + PC[letter.upper()] + (12 if letter.islower() else 0) + 12 * octs.count("'") - 12 * octs.count(",")
        k = (letter.upper(), m // 12)
        if acc:
            self.bar_acc[k] = {"^": 1, "^^": 2, "_": -1, "__": -2, "=": 0}[acc]
        return m + self.bar_acc.get(k, self.key_acc.get(letter.upper(), 0))

    def dur(self, n: F) -> F:
        d = n * self.unit
        if self.tup:
            d = d * self.tup.pop()
        return d

    def feed(self, music: str, line_no: int):
        prev = None
        pending_broken = None
        for m in TOKEN.finditer(music):
            if m["bad"]:
                raise Skip(f"unsupported ABC {m['bad']!r} in {music.strip()[:60]!r}")
            if m["intro"]:
                self.intro[0 if m["intro"] == "§" else 1] = self.t
            elif m["bar"]:
                if ":" in m["bar"]:
                    raise Skip("repeat signs")
                self.bar_acc = {}
                self.bar += 1
            elif m["tup"]:
                p = int(m.group(5))
                if p != 3:
                    raise Skip(f"tuplet ({p}")
                self.tup = [F(2, 3)] * 3
            elif m["note"] or m["chord"]:
                if m["chord"]:
                    inner = [NOTE_IN.fullmatch(x.group(0)) for x in NOTE_IN.finditer(m["inner"])]
                    pitches = [self.midi(x[1], x[2], x[3]) for x in inner]
                    n = length(inner[0][4], inner[0][5] or "") * length(m["clen"], m["csl"] or "")
                    pitch = self.pick(pitches)
                else:
                    pitch = self.midi(m["acc"], m["l"], m["oct"])
                    n = length(m["len"], m["sl"] or "")
                d = self.dur(n)
                if pending_broken:
                    d = d * pending_broken
                    pending_broken = None
                prev = [self.t, d, pitch, False, line_no, self.bar]
                self.notes.append(prev)
                self.t += d
            elif m["rest"]:
                d = self.dur(length(m["rlen"], m["rsl"] or ""))
                if pending_broken:
                    d = d * pending_broken
                    pending_broken = None
                self.t += d
                prev = None
            elif m["tie"]:
                if prev:
                    prev[3] = True
            elif m["broken"]:
                if not prev:
                    raise Skip("broken rhythm after rest")
                a, b = (F(3, 2), F(1, 2)) if m["broken"] == ">" else (F(1, 2), F(3, 2))
                self.t -= prev[1]
                prev[1] = prev[1] * a
                self.t += prev[1]
                pending_broken = b


def lyric_tokens(w: str):
    """ABC w: line → [(kind, text, hyphen)], kind in syl / hold / bar."""
    w = w.replace("\\-", "\u2010")
    out, cur = [], ""
    def flush(hyphen=False):
        nonlocal cur
        if cur:
            out.append(("syl", cur.replace("~", " ").replace("\u2010", "-"), hyphen))
        cur = ""
    for ch in w.strip():
        if ch in " \t":
            flush()
        elif ch == "-":
            if cur:
                flush(True)
            else:
                out.append(("hold", "", False))   # "syl- - next": second hyphen holds
        elif ch in "_*":
            flush()
            out.append(("hold" if ch == "_" else "skip", "", False))
        elif ch == "|":
            flush()
            out.append(("bar", "", False))
        else:
            cur += ch
    flush()
    return out


def parse(t: str, metrical: str = ""):
    if not re.search(r"^C:.*copyright:\s*public domain", t, re.M | re.I):
        raise Skip("not marked public domain")
    head = {k: re.findall(rf"^{k}:\s*(.+?)\s*(?:%.*)?$", t, re.M) for k in "TCMLK"}
    if not head["K"] or not head["M"]:
        raise Skip("no key / meter")
    unit = F(head["L"][0].strip()) * 4 if head["L"] else F(1)     # in quarter notes
    key_acc, do_pc, key_name = key_info(head["K"][0])
    meter = head["M"][0].strip()
    if meter in ("C", "C|"):
        meter = {"C": "4/4", "C|": "2/2"}[meter]
    body = t[t.index("\nK:"):].split("\n", 2)[2]
    voices = {v: Voice(dict(key_acc), unit, min if v in "AB" else max) for v in VOICES.values()}
    q = None
    systems = []      # per melody line: list of w: lines
    line_no = -1
    last = None
    for raw in body.splitlines():
        line = raw.strip()
        if not line or line.startswith("%"):
            continue
        mv = re.match(r"\[V:\s*(\w+)[^\]]*\]\s*(.*)", line)
        if mv:
            names = STAVES.get(mv[1]) or ((VOICES[mv[1]],) if mv[1] in VOICES else ())
            if not names:          # descants, organ staves: not part of the four voices
                last = None
                continue
            music, qq = clean_music(mv[2])
            q = q or qq
            if names[0] == "S":
                line_no += 1
                systems.append([])
            for name in names:
                voices[name].feed(music, line_no)
            last = names[0]
        elif line.startswith("w:"):
            if last == "S":
                systems[-1].append(lyric_tokens(line[2:]))
        elif re.match(r"[A-Za-z]:", line) or line.startswith("%%"):
            continue
        else:
            raise Skip(f"untagged music line {line[:40]!r}")
    S = voices["S"]
    if not S.notes or any(not voices[v].notes for v in "ATB"):
        raise Skip("needs four voices")
    total = S.t
    if any(abs(voices[v].t - total) > F(1, 8) for v in "ATB"):
        raise Skip("voices differ in length: " + " ".join(f"{v}={float(voices[v].t)}" for v in "SATB"))
    if not q:
        raise Skip("no tempo")
    qsec = 60.0 / (int(q[2]) * float(F(q[1]) * 4))

    counts = [len(s) for s in systems if len(s) > 1]
    n_verses = min(min(counts) if counts else 1, MAX_VERSES)
    if not any(systems):
        raise Skip("no lyrics")

    # ---- align each verse to melody notes: groups of (text, hyphen, [note indices]) ----
    by_line = {}
    for i, n in enumerate(S.notes):
        by_line.setdefault(n[4], []).append(i)
    def strip_no(toks):
        if toks and toks[0][0] == "syl":
            toks = [("syl", re.sub(r"^\d+\.?\s*", "", toks[0][1]), toks[0][2])] + toks[1:]
        return [tk for tk in toks if not (tk[0] == "syl" and not tk[1].strip())]

    def assign(v, base):
        """note index → (text, hyphen) or None (the note continues the syllable before it)."""
        out = {}
        for ln, wl in enumerate(systems):
            idxs = by_line.get(ln, [])
            toks = strip_no(wl[v]) if len(wl) > v else []
            p = 0
            for k, (kind, textv, hy) in enumerate(toks):
                if kind == "skip":
                    # one or two * are a melisma; a longer run means
                    # "nothing written here": the refrain, which is printed under verse 1 only
                    lo = hi = k
                    while lo > 0 and toks[lo - 1][0] == "skip":
                        lo -= 1
                    while hi + 1 < len(toks) and toks[hi + 1][0] == "skip":
                        hi += 1
                    run = hi - lo + 1 >= 3
                    if p < len(idxs):
                        out[idxs[p]] = base.get(idxs[p]) if (run and base is not None) else None
                        p += 1
                    continue
                if kind == "bar":
                    b = S.notes[idxs[p - 1]][5] if p else -1
                    while p < len(idxs) and S.notes[idxs[p]][5] <= b:
                        out[idxs[p]] = None; p += 1
                    continue
                if p >= len(idxs):
                    raise Skip(f"verse {v+1} line {ln+1}: more syllables than notes")
                out[idxs[p]] = None if kind == "hold" else (textv, hy)
                p += 1
            rest = idxs[p:]         # refrains and repeated endings are written under verse 1 only
            for i in rest:
                out[i] = base.get(i) if (base is not None and len(rest) >= 3) else None
        return out

    def own_notes(v):
        got = set()
        for ln, wl in enumerate(systems):
            idxs = by_line.get(ln, [])
            if len(wl) > v:
                toks = strip_no(wl[v])
                p = 0
                for kind, _, _ in toks:
                    if kind == "bar":
                        continue
                    if kind == "syl" and p < len(idxs):
                        got.add(idxs[p])
                    p += 1
        return got

    verses = []
    first = assign(0, None)
    for v in range(n_verses):
        amap = first if v == 0 else assign(v, first)
        groups = []
        for i in range(len(S.notes)):
            a = amap.get(i)
            if a is None:
                if not groups:
                    raise Skip("notes before any syllable")
                groups[-1][2].append(i)
            else:
                groups.append([a[0], a[1], [i]])
        verses.append(groups)

    # ---- line breaks, shared by every verse as note positions ----
    # the hymnal's metre (syllables per poetic line) first; punctuation for whatever it does not cover
    g1 = verses[0]
    refrain_note = None
    if n_verses > 1:
        mine = own_notes(1)
        tail = [g[2][0] for g in g1 if g[2][0] > max(mine)] if mine else []
        refrain_note = tail[0] if tail else None
    nums = METERS.get(metrical.strip().split(" ")[0], [int(x) for x in re.findall(r"^\d+|(?<= )\d+(?= |$)", metrical)])
    PUNCT = re.compile(r"[.,;:!?][\"'”’)`]*$")
    STRONG = re.compile(r"[.;:!?][\"'”’)`]*$")
    word_end = lambda k: 0 <= k < len(g1) and not g1[k][1]
    punct = lambda k: word_end(k) and bool(PUNCT.search(g1[k][0]))
    breaks, done = [], 0
    for n in nums:            # a poetic line ends near done+n: sung texts add or drop a syllable here and there
        target = done + n
        if target >= len(g1):
            break
        order = [(punct, 0), (punct, 1), (punct, -1), (word_end, 0), (punct, 2), (punct, -2), (word_end, 1), (word_end, -1)]
        pick = next((target + o for f, o in order if target + o - 1 > done and target + o < len(g1) and f(target + o - 1)), None)
        if pick is None:
            break
        breaks.append(g1[pick][2][0])
        done = pick
    if not nums:
        done = 0
    start = done
    last_word_end = None
    pending_refrain = False
    for gi in range(done, len(g1) - 1):
        textv, hy, idxs = g1[gi]
        nxt = g1[gi + 1]
        count = gi - start + 1
        we = not hy
        strong = we and STRONG.search(textv)
        comma = we and PUNCT.search(textv)
        if refrain_note is not None and nxt[2][0] == refrain_note:
            pending_refrain = True
        if (pending_refrain and we) or (strong and count >= 4) or (comma and count >= 6):
            breaks.append(nxt[2][0]); start = gi + 1; last_word_end = None; pending_refrain = False
        elif count >= 13 and last_word_end is not None:
            breaks.append(g1[last_word_end][2][0]); start = last_word_end; last_word_end = None
        elif we and count >= 6:
            last_word_end = gi + 1

    # a stray word or two left over at a line end belongs with the line before it
    starts1 = [g[2][0] for g in g1]
    for b in sorted(breaks, reverse=True):
        k = starts1.index(b)
        nxt_b = min((x for x in breaks if x > b), default=None)
        size = (starts1.index(nxt_b) if nxt_b is not None else len(g1)) - k
        if size <= 2 and k > 0 and not PUNCT.search(g1[k - 1][0]):
            breaks.remove(b)

    out_verses = []
    for groups in verses:
        starts = [g[2][0] for g in groups]
        cut = set()
        for b in breaks:
            k = next((i for i, x in enumerate(starts) if x >= b), None)
            if k is not None and 0 < k < len(groups) and groups[k - 1][1]:      # never cut inside a word
                back = next((j for j in range(k - 1, 0, -1) if not groups[j - 1][1]), None)
                fwd = next((j for j in range(k + 1, len(groups)) if not groups[j - 1][1]), None)
                k = back if back is not None and (fwd is None or k - back <= fwd - k) else fwd
            if k:
                cut.add(starts[k])
        lines, cur = [], []
        for textv, hy, idxs in groups:
            if idxs[0] in cut and cur:
                lines.append(cur); cur = []
            cur.append([textv + ("-" if hy else ""), 0 if hy else 1, idxs[0], idxs[-1]])
        if cur:
            lines.append(cur)
        out_verses.append(lines)

    bar_len = F(meter) * 4 if "/" in meter else F(4)
    intro = S.intro if S.intro[0] is not None and S.intro[1] is not None and S.intro[1] > S.intro[0] else [max(F(0), total - 2 * bar_len), total]
    pack = lambda v: [[float(a), float(b), c, 1 if tie else 0] for a, b, c, tie, _, _ in voices[v].notes]
    credit = [c for c in head["C"] if not c.lower().startswith("copyright")]
    return {
        "title": head["T"][0], "credits": credit, "key": key_name, "doPc": do_pc, "meter": meter, "bar": float(bar_len),
        "qsec": round(qsec, 4), "length": float(total), "intro": [float(intro[0]), float(intro[1])],
        "voices": {v: pack(v) for v in "SATB"}, "verses": out_verses,
    }


def main():
    src = Path(sys.argv[1])
    only = set(sys.argv[2:])
    catalog = json.loads((OUT / "_catalog.json").read_text(encoding="utf-8"))
    by_title = {}
    metrical = ""
    for f in sorted(src.glob("*.abc")):     # each file ends with the page header (metre, topics) of the next hymn
        text = f.read_text(encoding="utf-8")
        for block in tunes_in(text):
            for title in re.findall(r"^T:\s*(.+?)\s*$", block, re.M):
                by_title.setdefault(title, (block, metrical))
        m = re.findall(r"^%OHMETRICAL\s*(.*)$", text, re.M)
        if m:
            metrical = m[-1]
    ok = 0
    for entry in catalog:
        if only and entry["id"] not in only:
            continue
        text, metrical = by_title.get(entry["source"], (None, ""))
        if text is None:
            print(f"✗ {entry['id']}: no tune titled {entry['source']!r}")
            continue
        try:
            h = parse(text, metrical)
            h["title"] = entry["source"]
        except Skip as e:
            print(f"✗ {entry['id']}: {e}")
            continue
        h = {"id": entry["id"], "ko": entry["ko"], **h}
        (OUT / f"{entry['id']}.json").write_text(json.dumps(h, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        ok += 1
        print(f"✓ {entry['id']}: {len(h['verses'])} verses × {len(h['verses'][0])} lines, {h['length'] * h['qsec']:.0f}s per verse, key {h['key']} {h['meter']}")
    print(f"{ok} hymns → {OUT}")


if __name__ == "__main__":
    main()
