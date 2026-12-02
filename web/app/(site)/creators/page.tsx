import PayoutSettings from '@/components/PayoutSettings';
import Link from 'next/link';
import { config, stripeEnabled } from '@/lib/config';
import { creatorLabel } from '@/lib/display';
import { MIN_PAYOUT_CENTS } from '@/lib/fees';
import { getI18n } from '@/lib/i18n/server';
import { currentUser, isAdminUser } from '@/lib/auth';
import { creatorBalances, monthPool } from '@/lib/payouts';
import { listCreators, listLedger, listSongs, monthOf, playsFor } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function CreatorsPage() {
  const { t, money, moneyExact, num, locale } = await getI18n();
  const user = await currentUser();
  const ledger = listLedger();
  const month = monthOf();
  const creators = listCreators();
  const songs = listSongs({ includeAll: true });
  const plays = playsFor(month);
  const balances = creatorBalances(ledger);
  const pool = monthPool(ledger, month, config.creatorShare);
  const monthPlays = Object.values(plays).reduce((a, b) => a + b, 0);
  const nothingYet = pool === 0 && monthPlays === 0 && ledger.length === 0;
  const pct = Math.round(config.creatorShare * 100);
  const min = money(MIN_PAYOUT_CENTS);
  const perPlay = monthPlays ? new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 4 }).format(pool / 100 / monthPlays) : '—';

  const rows = creators.map(c => {
    const mine = ledger.filter(e => e.creatorId === c.id && e.status !== 'failed');
    const sum = (f: (e: (typeof mine)[number]) => boolean) => mine.filter(f).reduce((a, e) => a + e.creatorCents, 0);
    const songIds = songs.filter(s => s.creatorId === c.id).map(s => s.id);
    return {
      c,
      songs: songIds.length,
      plays: songIds.reduce((a, id) => a + (plays[id] ?? 0), 0),
      tips: sum(e => e.type === 'tip'),
      royalty: sum(e => e.type === 'royalty'),
      paid: sum(e => e.type === 'payout') + sum(e => e.type === 'tip' && e.settled),
      balance: balances[c.id] ?? 0,
    };
  }).sort((a, b) => b.balance - a.balance || b.plays - a.plays);

  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h1>{t('creators.title')}</h1>
        <p className="lede">{t('creators.lede', { pct, min })}</p>
      </div>
      {nothingYet && <p className="empty">{t('creators.empty')}</p>}
      <div className="kpis">
        <div className="kpi"><span className="v">{moneyExact(pool)}</span><span className="l">{t('creators.kpi.pool', { month })}</span></div>
        <div className="kpi"><span className="v num">{num(monthPlays)}</span><span className="l">{t('creators.kpi.plays', { month })}</span></div>
        <div className="kpi"><span className="v">{perPlay}</span><span className="l">{t('creators.kpi.perPlay')}</span></div>
        <div className="kpi"><span className="v">{moneyExact(Object.values(balances).reduce((a, b) => a + Math.max(0, b), 0))}</span><span className="l">{t('creators.kpi.owed')}</span></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>
            <th>{t('creators.col.creator')}</th><th>{t('creators.col.songs')}</th><th>{t('creators.col.plays')}</th><th>{t('creators.col.tips')}</th>
            <th>{t('creators.col.royalty')}</th><th>{t('creators.col.paid')}</th><th>{t('creators.col.owed')}</th><th>{t('creators.col.method')}</th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8}>{t('creators.none')}</td></tr>}
            {rows.map(r => {
              const l = creatorLabel(r.c.name);
              return (
                <tr key={r.c.id}>
                  <td>{l.name}{l.example && <> <span className="pill muted">{t('common.example')}</span></>}</td>
                  <td className="num">{num(r.songs)}</td>
                  <td className="num">{num(r.plays)}</td>
                  <td className="num">{moneyExact(r.tips)}</td>
                  <td className="num">{moneyExact(r.royalty)}</td>
                  <td className="num">{moneyExact(r.paid)}</td>
                  <td className="num" style={{ fontWeight: 700 }}>{moneyExact(r.balance)}</td>
                  <td>{r.c.payoutMethod === 'paypal' ? <span className="pill">PayPal</span> : r.c.payoutMethod === 'stripe' ? <span className="pill">Stripe</span> : <span className="pill muted">{t('creators.needMethod')}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="two">
        {user ? (
          <PayoutSettings creators={creators.filter(c => c.ownerId === user.id || isAdminUser(user)).map(c => ({ id: c.id, name: c.name, payoutMethod: c.payoutMethod, paypalEmail: c.paypalEmail ?? '' }))} stripe={stripeEnabled()} />
        ) : (
          <div className="panel"><h3>{t('payout.title')}</h3><p className="note">{t('auth.neededPayout')}</p><div><a className="btn primary" href="/signin?next=/creators">{t('auth.signin')}</a></div></div>
        )}
        <div className="panel">
          <h3>{t('creators.how.title')}</h3>
          <ol className="note" style={{ margin: 0, paddingLeft: '1.2em', display: 'grid', gap: 6 }}>
            <li>{t('creators.how.1', { pct })}</li>
            <li>{t('creators.how.2')}</li>
            <li>{t('creators.how.3', { min })}</li>
            <li>{t('creators.how.4')}</li>
          </ol>
          <Link href="/admin" className="admin-link">{t('creators.adminLink')}</Link>
        </div>
      </div>
    </>
  );
}
