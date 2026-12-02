'use client';
// Live chat + reactions for a room. Live: Server-Sent Events. Replay: the recorded chat, shown
// up to the frame on screen. Viewers can report and personally block; moderators hide, mute, and
// set slow mode or turn chat off.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from './I18nProvider';

type Msg = { id: string; userId: string; name: string; text: string; at: number };
type Mode = 'open' | 'slow' | 'off';
export type Viewer = { signedIn: boolean; userId: string | null; isMod: boolean };

export const REACTION_EMOJI = { amen: '🙏', hallelujah: '🙌', heart: '❤️', peace: '🕊️' } as const;
type Kind = keyof typeof REACTION_EMOJI;
const BLOCK_KEY = 'cy_blocked';
const readBlocked = (): string[] => { try { return JSON.parse(localStorage.getItem(BLOCK_KEY) ?? '[]') } catch { return [] } };

export default function RoomChat({ roomId, status, inviteKey, viewer, getWall }: {
  roomId: string; status: 'ready' | 'live' | 'ended'; inviteKey: string | null; viewer: Viewer; getWall: () => number | null;
}) {
  const { t } = useI18n();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [mode, setMode] = useState<Mode>('open');
  const [counts, setCounts] = useState<Partial<Record<Kind, number>>>({});
  const [floats, setFloats] = useState<{ id: number; kind: Kind; x: number }[]>([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [blocked, setBlocked] = useState<string[]>([]);
  const [menu, setMenu] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [wall, setWall] = useState<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const stick = useRef(true);
  const floatId = useRef(0);
  const q = inviteKey ? `?k=${encodeURIComponent(inviteKey)}` : '';
  const headers = { 'Content-Type': 'application/json', ...(inviteKey ? { 'x-room-key': inviteKey } : {}) };

  useEffect(() => setBlocked(readBlocked()), []);

  function float(kind: Kind) {
    const id = ++floatId.current;
    setFloats(f => [...f.slice(-24), { id, kind, x: 10 + Math.random() * 80 }]);
    setTimeout(() => setFloats(f => f.filter(x => x.id !== id)), 2600);
  }

  // live: SSE; replay: the whole recorded chat once
  useEffect(() => {
    if (status === 'ended') {
      fetch(`/api/rooms/${roomId}/chat${q}`).then(r => (r.ok ? r.json() : [])).then(setMsgs);
      const iv = setInterval(() => setWall(getWall()), 500);
      return () => clearInterval(iv);
    }
    const es = new EventSource(`/api/rooms/${roomId}/events${q}`);
    const on = (ev: string, fn: (d: any) => void) => es.addEventListener(ev, e => fn(JSON.parse((e as MessageEvent).data)));
    on('init', d => { setMsgs(d.chat); setMode(d.chatMode); setCounts(d.reactions) });
    on('chat', d => setMsgs(m => (m.some(x => x.id === d.id) ? m : [...m.slice(-299), d])));
    on('hide', d => setMsgs(m => m.filter(x => x.id !== d.id)));
    on('mode', d => setMode(d.chatMode));
    on('react', d => { setCounts(c => ({ ...c, [d.kind]: d.count })); float(d.kind) });
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, status, q]);

  const shown = msgs.filter(m => !blocked.includes(m.userId) && (status !== 'ended' || (wall != null && m.at <= wall)));
  useEffect(() => { const el = listRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight }, [shown.length]);

  async function post(path: string, data: unknown) {
    const r = await fetch(`/api/rooms/${roomId}/${path}`, { method: 'POST', headers, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, error: j.error as string | undefined };
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setErr('');
    const r = await post('chat', { text });
    if (r.ok) { setText(''); stick.current = true } else setErr(r.error ?? t('err.badRequest'));
  }
  async function react(kind: Kind) {
    const r = await post('react', { kind });
    if (r.ok) navigator.vibrate?.(10);
  }
  async function report(id: string, reason: string) {
    const r = await post('report', { msgId: id, reason });
    setReporting(null); setMenu(null);
    setNotice(r.ok ? t('chat.reported') : r.error ?? '');
  }
  async function moderate(action: string, extra: Record<string, string>) {
    const r = await post('moderate', { action, ...extra });
    setMenu(null);
    if (!r.ok) setNotice(r.error ?? '');
  }
  function block(userId: string, on: boolean) {
    const next = on ? [...new Set([...blocked, userId])] : blocked.filter(x => x !== userId);
    setBlocked(next); setMenu(null);
    try { localStorage.setItem(BLOCK_KEY, JSON.stringify(next)) } catch { /* private mode */ }
  }

  const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const canType = status === 'live' || status === 'ready';

  return (
    <section className="panel chat" aria-label={t('chat.title')}>
      <div className="chat-head">
        <h3>{status === 'ended' ? t('chat.replay') : t('chat.title')}</h3>
        {viewer.isMod && status !== 'ended' && (
          <label className="mini">{t('chat.mode.label')}
            <select value={mode} onChange={e => moderate('mode', { mode: e.target.value })}>
              {(['open', 'slow', 'off'] as const).map(m => <option key={m} value={m}>{t(`chat.mode.${m}`)}</option>)}
            </select>
          </label>
        )}
      </div>

      {status === 'live' && (
        <div className="reactions" role="group" aria-label={t('react.label')}>
          <div className="floats" aria-hidden="true">{floats.map(f => <span key={f.id} style={{ left: `${f.x}%` }}>{REACTION_EMOJI[f.kind]}</span>)}</div>
          {(Object.keys(REACTION_EMOJI) as Kind[]).map(k => (
            <button key={k} className="react-btn" onClick={() => react(k)} aria-label={t(`react.${k}`)} title={t(`react.${k}`)}>
              <span aria-hidden="true">{REACTION_EMOJI[k]}</span> <small>{counts[k] ?? 0}</small>
            </button>
          ))}
        </div>
      )}

      <ol className="chat-list" ref={listRef} aria-live="polite"
        onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}>
        {shown.length === 0 && <li className="note chat-empty">{t('chat.empty')}</li>}
        {shown.map(m => {
          const mine = m.userId === viewer.userId;
          return (
            <li key={m.id} className={`chat-msg${mine ? ' mine' : ''}`}>
              <div className="chat-line">
                <b>{m.name}</b> <span className="chat-text">{m.text}</span>
                <time className="note">{time(m.at)}</time>
                {!mine && (viewer.signedIn || viewer.isMod) && (
                  <button className="chat-more" aria-label={t('chat.actions')} aria-expanded={menu === m.id} onClick={() => setMenu(menu === m.id ? null : m.id)}>⋯</button>
                )}
              </div>
              {menu === m.id && (
                <div className="chat-menu">
                  {reporting === m.id ? (
                    <>
                      <span className="note">{t('chat.reportWhy')}</span>
                      {(['spam', 'abuse', 'other'] as const).map(r => <button key={r} className="ghost" onClick={() => report(m.id, r)}>{t(`chat.reason.${r}`)}</button>)}
                    </>
                  ) : (
                    <>
                      {viewer.signedIn && <button className="ghost" onClick={() => setReporting(m.id)}>{t('chat.report')}</button>}
                      <button className="ghost" onClick={() => block(m.userId, true)}>{t('chat.block')}</button>
                      {viewer.isMod && <button className="ghost" onClick={() => moderate('hide', { msgId: m.id })}>{t('chat.hide')}</button>}
                      {viewer.isMod && status !== 'ended' && <button className="ghost" onClick={() => moderate('mute', { userId: m.userId })}>{t('chat.mute')}</button>}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {notice && <p className="note" role="status">{notice}</p>}
      {blocked.length > 0 && <button className="linkish note" onClick={() => { setBlocked([]); try { localStorage.removeItem(BLOCK_KEY) } catch { /* */ } }}>{t('chat.unblockAll', { n: blocked.length })}</button>}

      {canType && (mode === 'off' ? <p className="note">{t('chat.off')}</p> : viewer.signedIn ? (
        <form className="chat-form" onSubmit={send}>
          <input value={text} onChange={e => setText(e.target.value)} maxLength={300} placeholder={t('chat.placeholder')} aria-label={t('chat.placeholder')} />
          <button className="primary" disabled={!text.trim()}>{t('chat.send')}</button>
          {mode === 'slow' && <span className="note chat-slow">{t('chat.mode.slowNote')}</span>}
          {err && <p className="err" role="alert">{err}</p>}
        </form>
      ) : (
        <p className="note"><Link href={`/signin?next=${encodeURIComponent(`/watch/${roomId}${q}`)}`}>{t('chat.signIn')}</Link></p>
      ))}
    </section>
  );
}
