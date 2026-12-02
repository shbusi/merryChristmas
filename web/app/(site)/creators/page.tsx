import PayoutSettings from '@/components/PayoutSettings';
import AdminPanel from '@/components/AdminPanel';
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { MIN_PAYOUT_CENTS, usd } from '@/lib/fees';
import { creatorBalances, monthPool } from '@/lib/payouts';
import { listCreators, listLedger, listSongs, monthOf, playsFor } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default function CreatorsPage() {
  const ledger = listLedger();
  const month = monthOf();
  const creators = listCreators();
  const songs = listSongs({ includeAll: true });
  const plays = playsFor(month);
  const balances = creatorBalances(ledger);
  const pool = monthPool(ledger, month, config.creatorShare);
  const monthPlays = Object.values(plays).reduce((a, b) => a + b, 0);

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
        <h1>크리에이터 정산</h1>
        <p className="lede">구독 매출의 {Math.round(config.creatorShare * 100)}%를 로열티 풀로 모아 재생 수대로 나누고, 후원금은 수수료를 뺀 금액을 지급합니다. 잔액이 {usd(MIN_PAYOUT_CENTS)} 이상이면 매월 Stripe 또는 PayPal로 지급됩니다.</p>
      </div>
      <div className="kpis">
        <div className="kpi"><span className="v">{usd(pool)}</span><span className="l">{month} 로열티 풀 (현재까지)</span></div>
        <div className="kpi"><span className="v num">{monthPlays.toLocaleString()}</span><span className="l">{month} 재생 수</span></div>
        <div className="kpi"><span className="v">{monthPlays ? `$${(pool / 100 / monthPlays).toFixed(4)}` : '—'}</span><span className="l">재생 1회당 예상 로열티</span></div>
        <div className="kpi"><span className="v">{usd(Object.values(balances).reduce((a, b) => a + Math.max(0, b), 0))}</span><span className="l">지급 대기 합계</span></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>크리에이터</th><th>곡</th><th>이번 달 재생</th><th>후원 (수수료 후)</th><th>로열티</th><th>지급 완료</th><th>지급 대기</th><th>정산 수단</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8}>아직 크리에이터가 없습니다.</td></tr>}
            {rows.map(r => (
              <tr key={r.c.id}>
                <td>{r.c.name}</td>
                <td className="num">{r.songs}</td>
                <td className="num">{r.plays.toLocaleString()}</td>
                <td className="num">{usd(r.tips)}</td>
                <td className="num">{usd(r.royalty)}</td>
                <td className="num">{usd(r.paid)}</td>
                <td className="num" style={{ fontWeight: 700 }}>{usd(r.balance)}</td>
                <td>{r.c.payoutMethod === 'paypal' ? <span className="pill">PayPal</span> : r.c.payoutMethod === 'stripe' ? <span className="pill">Stripe</span> : <span className="pill muted">미등록</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="two">
        <PayoutSettings creators={creators.map(c => ({ id: c.id, name: c.name, payoutMethod: c.payoutMethod, paypalEmail: c.paypalEmail ?? '' }))} stripe={stripeEnabled()} />
        <AdminPanel month={month} live={{ stripe: stripeEnabled(), paypal: paypalEnabled() }} />
      </div>
    </>
  );
}
