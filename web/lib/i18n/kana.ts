// Japanese kana → Hepburn romaji (for the pronunciation line). Kanji pass through unchanged,
// so lyrics should carry readings as {漢字|かな} (see ruby.ts). Self-contained.

const BASE: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o', か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so', た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no', は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo', や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro', わ: 'wa', ゐ: 'i', ゑ: 'e', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go', ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do', ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po', ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o', ゔ: 'vu',
};
const YOON: Record<string, string> = { ゃ: 'a', ゅ: 'u', ょ: 'o' };

const toHira = (s: string) => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

export function kanaToRomaji(input: string): string {
  const s = [...toHira(input)];
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === 'っ') {                                  // sokuon: double the next consonant
      const nxt = BASE[s[i + 1]] ?? '';
      out += nxt.startsWith('ch') ? 't' : nxt[0] && !'aeiou'.includes(nxt[0]) ? nxt[0] : '';
      continue;
    }
    if (c === 'ー') { out += out.match(/[aeiou]$/)?.[0] ?? ''; continue }
    if (c in YOON && out) {                            // small ya/yu/yo merge with the previous kana
      if (/(shi|chi|ji)$/.test(out)) out = out.slice(0, -1) + YOON[c];
      else out = out.replace(/i$/, '') + 'y' + YOON[c];
      continue;
    }
    if (c === 'ん') { out += /^[aiueoy]/.test(BASE[s[i + 1]] ?? '') ? "n'" : 'n'; continue }
    out += BASE[c] ?? c;
  }
  return out;
}
