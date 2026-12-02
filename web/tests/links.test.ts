import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLink, hostOf, withAffiliate } from '../lib/links.ts';

test('links must be https with a real host and a sensible title', () => {
  const ok = checkLink({ kind: 'sheet', title: '  Silent   Night SATB ', url: 'https://hymnary.org/text/silent_night' });
  assert.deepEqual(ok, { ok: true, link: { kind: 'sheet', title: 'Silent Night SATB', url: 'https://hymnary.org/text/silent_night', sponsored: undefined } });
  for (const url of ['http://example.com/a', 'javascript:alert(1)', 'https://user:pw@example.com/', 'https://localhost/x', 'not a url', ''])
    assert.deepEqual(checkLink({ kind: 'book', title: 'A book', url }), { ok: false, code: 'url' }, url);
  assert.deepEqual(checkLink({ kind: 'book', title: 'A', url: 'https://example.com' }), { ok: false, code: 'title' });
  assert.deepEqual(checkLink({ kind: 'ad', title: 'A book', url: 'https://example.com' }), { ok: false, code: 'kind' });
  assert.equal((checkLink({ kind: 'book', title: 'A book', url: 'https://example.com', sponsored: 'yes' }) as { link: { sponsored?: boolean } }).link.sponsored, undefined, 'only a real boolean marks a paid placement');
});

test('affiliate tag is added to Amazon links only, and only when configured', () => {
  assert.deepEqual(withAffiliate('https://www.amazon.com/dp/B000?ref=x', undefined), { url: 'https://www.amazon.com/dp/B000?ref=x', affiliate: false });
  assert.deepEqual(withAffiliate('https://www.amazon.com/dp/B000?ref=x&tag=other-20', 'gido-20'), { url: 'https://www.amazon.com/dp/B000?ref=x&tag=gido-20', affiliate: true });
  assert.deepEqual(withAffiliate('https://notamazon.com/dp/B000', 'gido-20'), { url: 'https://notamazon.com/dp/B000', affiliate: false });
  assert.deepEqual(withAffiliate('https://amazon.com.evil.example/dp/B000', 'gido-20').affiliate, false);
  assert.equal(hostOf('https://www.hymnary.org/x'), 'hymnary.org');
});
