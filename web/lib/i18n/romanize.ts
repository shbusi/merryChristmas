// Korean → Revised Romanization (국어의 로마자 표기법), with the sound changes that matter
// most when singing: liaison (연음), ㄹ+ㄹ / ㄴ+ㄹ / ㄹ+ㄴ → ll, and nasalisation (비음화).
// Not a full pronunciation engine (no 경음화/구개음화 dictionary cases). Self-contained.

const INI = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const MED = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
type Cls = 'k' | 't' | 'p' | 'n' | 'm' | 'ng' | 'l';
// Final consonant (index 1..27) → [sound at end of syllable, class, romanization it takes when it moves onto a following vowel]
const FIN: Record<number, [string, Cls, string | null]> = {
  1: ['k', 'k', 'g'], 2: ['k', 'k', 'kk'], 3: ['k', 'k', 'ks'], 4: ['n', 'n', 'n'], 5: ['n', 'n', 'nj'], 6: ['n', 'n', 'n'],
  7: ['t', 't', 'd'], 8: ['l', 'l', 'r'], 9: ['k', 'k', 'lg'], 10: ['m', 'm', 'lm'], 11: ['l', 'l', 'lb'], 12: ['l', 'l', 'ls'],
  13: ['l', 'l', 'lt'], 14: ['p', 'p', 'lp'], 15: ['l', 'l', 'r'], 16: ['m', 'm', 'm'], 17: ['p', 'p', 'b'], 18: ['p', 'p', 'ps'],
  19: ['t', 't', 's'], 20: ['t', 't', 'ss'], 21: ['ng', 'ng', null], 22: ['t', 't', 'j'], 23: ['t', 't', 'ch'], 24: ['k', 'k', 'k'],
  25: ['t', 't', 't'], 26: ['p', 'p', 'p'], 27: ['t', 't', ''],
};
const I_N = 2, I_R = 5, I_M = 6, I_SILENT = 11;

type Syl = { raw: string } | { i: number; m: number; f: number };

function decompose(ch: string): Syl {
  const c = ch.codePointAt(0)! - 0xac00;
  if (c < 0 || c > 11171) return { raw: ch };
  return { i: Math.floor(c / 588), m: Math.floor((c % 588) / 28), f: c % 28 };
}

function romanizeWord(word: string): string {
  const syl = [...word].map(decompose);
  const lead = syl.map(s => ('raw' in s ? '' : INI[s.i]));
  let out = '';
  syl.forEach((s, k) => {
    if ('raw' in s) { out += s.raw; return }
    out += lead[k] + MED[s.m];
    if (!s.f) return;
    const [end, cls, moved] = FIN[s.f];
    const next = syl[k + 1];
    if (next && !('raw' in next)) {
      if (next.i === I_SILENT && moved !== null) { lead[k + 1] = moved; return }       // 연음 (ㅎ drops)
      if ((cls === 'l' && (next.i === I_R || next.i === I_N)) || (cls === 'n' && next.i === I_R)) {
        out += 'l'; lead[k + 1] = 'l'; return;                                          // ㄹㄹ, ㄹㄴ, ㄴㄹ → ll
      }
      if (next.i === I_N || next.i === I_M) {                                          // 비음화
        out += cls === 'k' ? 'ng' : cls === 't' ? 'n' : cls === 'p' ? 'm' : end;
        return;
      }
    }
    out += end;
  });
  return out;
}

/** Romanize Korean text, leaving non-Hangul characters and spacing as they are. */
export function romanizeKo(text: string): string {
  return text.split(/(\s+)/).map(part => (part && !/^\s+$/.test(part) ? romanizeWord(part) : part)).join('');
}
