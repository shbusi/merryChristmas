import { test } from 'node:test';
import assert from 'node:assert/strict';
import { negotiate, matchLocale } from '../lib/i18n/locales.ts';
import { makeT, money } from '../lib/i18n/core.ts';
import { romanizeKo } from '../lib/i18n/romanize.ts';
import { kanaToRomaji } from '../lib/i18n/kana.ts';
import { parseRuby, stripRuby, readingOf } from '../lib/i18n/ruby.ts';
import { pronounce } from '../lib/i18n/pron.ts';
import { retime, splitSyllables, linesIn, mainLyrics } from '../lib/tracks.ts';
import { parseLrc } from '../lib/lyrics.ts';

test('locale negotiation', () => {
  assert.equal(negotiate(null, 'zh-TW,zh;q=0.9,en;q=0.8'), 'zh-Hant');
  assert.equal(negotiate(null, 'zh-CN'), 'zh-Hans');
  assert.equal(negotiate(null, 'pt-PT,pt;q=0.9'), 'pt-BR');
  assert.equal(negotiate(null, 'tl-PH'), 'fil');
  assert.equal(negotiate(null, 'fr-FR, de;q=0.5'), 'ko');           // unsupported → default
  assert.equal(negotiate(null, 'fr;q=0.9, ja;q=0.8'), 'ja');
  assert.equal(negotiate(null, 'en;q=0.2, es;q=0.9'), 'es');        // q wins over order
  assert.equal(negotiate('vi', 'ja'), 'vi');                         // cookie wins
  assert.equal(negotiate('xx', 'id-ID'), 'id');
  assert.equal(matchLocale('zh-Hant-HK'), 'zh-Hant');
});

test('t() interpolates and falls back', () => {
  const t = makeT({ a: '{n}곡' }, { b: 'fallback' });
  assert.equal(t('a', { n: 3 }), '3곡');
  assert.equal(t('b'), 'fallback');
  assert.equal(t('missing'), 'missing');
});

test('money follows locale', () => {
  assert.equal(money(500, 'en'), '$5');
  assert.equal(money(699, 'en'), '$6.99');
  assert.match(money(699, 'es'), /6,99/);
  assert.match(money(699, 'pt-BR'), /6,99/);
});

test('Korean romanization incl. liaison and ll', () => {
  assert.equal(romanizeKo('주 은혜 놀라워'), 'ju eunhye nollawo');
  assert.equal(romanizeKo('새벽 이슬 같은'), 'saebyeok iseul gateun');
  assert.equal(romanizeKo('주의 은혜로'), 'juui eunhyero');
  assert.equal(romanizeKo('신라'), 'silla');
  assert.equal(romanizeKo('국민'), 'gungmin');
  assert.equal(romanizeKo('좋아'), 'joa');
  assert.equal(romanizeKo('사랑해요!'), 'saranghaeyo!');
});

test('kana → romaji', () => {
  assert.equal(kanaToRomaji('きよしこのよる'), 'kiyoshikonoyoru');
  assert.equal(kanaToRomaji('しゅ'), 'shu');
  assert.equal(kanaToRomaji('きょう'), 'kyou');
  assert.equal(kanaToRomaji('がっこう'), 'gakkou');
  assert.equal(kanaToRomaji('まっちゃ'), 'matcha');
  assert.equal(kanaToRomaji('ほんや'), "hon'ya");
  assert.equal(kanaToRomaji('アーメン'), 'aamen');
});

test('ruby annotations', () => {
  const s = '{聖|きよ}し この{夜|よる}';
  assert.deepEqual(parseRuby(s), [{ base: '聖', reading: 'きよ' }, { base: 'し この' }, { base: '夜', reading: 'よる' }]);
  assert.equal(stripRuby(s), '聖し この夜');
  assert.equal(readingOf(s), 'きよし このよる');
  assert.equal(pronounce(s, 'ja'), 'kiyoshi konoyoru');
  assert.equal(pronounce('{平安|píng\'ān}{夜|yè}', 'zh-Hans'), "píng'ān yè");
  assert.equal(pronounce('平安夜', 'zh-Hant'), null);
  assert.equal(pronounce('Noche de paz', 'es'), null);
});

test('singable translation re-timed onto the melody', () => {
  const timed = parseLrc('[00:01.00]<00:01.00>Si-<00:01.50>lent <00:02.00>night<00:03.00>');
  assert.deepEqual(splitSyllables('고요한, 밤', 'ko').map(s => s.text), ['고', '요', '한,', '밤']);
  const [l] = retime(timed, ['고요 밤'], 'ko');
  assert.deepEqual(l.syllables.map(s => [s.text, s.start, s.space]), [['고', 1, false], ['요', 1.5, true], ['밤', 2, true]]);
  assert.throws(() => retime(timed, ['고요한 밤'], 'ko'), /syllables/);
  const song = { lang: 'en', title: 'x', lyrics: timed, tracks: [
    { id: 't1', lang: 'ko', kind: 'sing' as const, lyrics: retime(timed, ['고요 밤'], 'ko'), rights: 'own' as const, by: 'a', createdAt: '' },
    { id: 't2', lang: 'ja', kind: 'translation' as const, lines: ['きよしこの夜'], rights: 'own' as const, by: 'a', createdAt: '' },
  ] };
  assert.deepEqual(linesIn(song, 'ja'), ['きよしこの夜']);
  assert.deepEqual(linesIn(song, 'ko'), ['고요 밤']);
  assert.deepEqual(linesIn(song, 'en'), ['Si-lent night']);
  assert.equal(mainLyrics(song, 't1').lang, 'ko');
  assert.equal(mainLyrics(song, 'nope').lang, 'en');
});

import { buildTrack, TrackError } from '../lib/track-input.ts';

test('track input validation', () => {
  const song = { lang: 'en', lyrics: parseLrc('[00:01.00]<00:01.00>Si-<00:01.50>lent <00:02.00>night<00:03.00>\n[00:04.00]<00:04.00>ho-<00:04.50>ly<00:05.00>') };
  const meta = { id: 't', by: 'me', now: 'x' };
  const ok = buildTrack({ lang: 'ja', kind: 'translation', text: '{静|しず}かな{夜|よる}\n{聖|せい}なる', rights: 'own', attest: true }, song, meta);
  assert.deepEqual(ok.lines, ['{静|しず}かな{夜|よる}', '{聖|せい}なる']);
  const sing = buildTrack({ lang: 'ko', kind: 'sing', text: '고요 밤\n거룩', rights: 'own', attest: true }, song, meta);
  assert.equal(sing.lyrics![1].syllables[1].start, 4.5);
  const code = (input: object) => { try { buildTrack(input, song, meta); return 'ok' } catch (e) { return (e as TrackError).code } };
  assert.equal(code({ lang: 'en', kind: 'translation', text: 'a\nb', rights: 'own', attest: true }), 'track.sameLang');
  assert.equal(code({ lang: 'es', kind: 'translation', text: 'a', rights: 'own', attest: true }), 'track.lineCount');
  assert.equal(code({ lang: 'es', kind: 'translation', text: 'a\nb', rights: 'licensed', attest: true }), 'track.licensed');
  assert.equal(code({ lang: 'es', kind: 'translation', text: 'a\nb', rights: 'own' }), 'track.attest');
  assert.equal(code({ lang: 'xx', kind: 'translation', text: 'a\nb', rights: 'own', attest: true }), 'track.lang');
  assert.equal(code({ lang: 'ko', kind: 'sing', text: '고요한 밤\n거룩', rights: 'own', attest: true }), 'track.syllables');
  assert.equal(code({ lang: 'es', kind: 'sing', text: '[00:01.00]No-che de paz\n[00:04.00]san-ta', rights: 'pd', attest: 'on' }), 'ok');
});
