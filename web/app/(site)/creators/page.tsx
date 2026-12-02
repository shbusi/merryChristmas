import PayoutSettings from '@/components/PayoutSettings';
import Link from 'next/link';
import { config, stripeEnabled } from '@/lib/config';
import { creatorLabel } from '@/lib/display';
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
  const nothingYet = pool === 0 && monthPlays === 0 && ledger.length === 0;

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
        <p className="lede">구독료의 {Math.round(config.creatorShare * 100)}%는 그달 재생 수대로 나누고, 후원금은 수수료를 뺀 금액을 그대로 드립니다. 받을 돈이 {usd(MIN_PAYOUT_CENTS).replace('.00', '')} 이상 쌓이면 매달 PayPal이나 은행 계좌(Stripe)로 보내 드립니다.</p>
      </div>
      {nothingYet && <p className="empty">이번 달 정산 내역이 아직 없습니다. 누군가 곡을 30초 이상 부르면 재생 수가, 구독이나 후원이 들어오면 금액이 여기에 쌓입니다.</p>}
      <div className="kpis">
        <div className="kpi"><span className="v">{usd(pool)}</span><span className="l">{month} 로열티 풀 (현재까지)</span></div>
        <div className="kpi"><span className="v num">{monthPlays.toLocaleString()}</span><span className="l">{month} 재생 수</span></div>
        <div className="kpi"><span className="v">{monthPlays ? `$${(pool / 100 / monthPlays).toFixed(4)}` : '—'}</span><span className="l">재생 1회당 예상 로열티</span></div>
        <div className="kpi"><span className="v">{usd(Object.values(balances).reduce((a, b) => a + Math.max(0, b), 0))}</span><span className="l">크리에이터가 받을 금액 합계</span></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>크리에이터</th><th>곡</th><th>이번 달 재생</th><th>후원 (수수료 후)</th><th>로열티</th><th>지급 완료</th><th>받을 금액</th><th>받는 곳</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8}>아직 크리에이터가 없습니다.</td></tr>}
            {rows.map(r => (
              <tr key={r.c.id}>
                <td>{creatorLabel(r.c.name).name}{creatorLabel(r.c.name).example && <> <span className="pill muted">예시</span></>}</td>
                <td className="num">{r.songs}</td>
                <td className="num">{r.plays.toLocaleString()}</td>
                <td className="num">{usd(r.tips)}</td>
                <td className="num">{usd(r.royalty)}</td>
                <td className="num">{usd(r.paid)}</td>
                <td className="num" style={{ fontWeight: 700 }}>{usd(r.balance)}</td>
                <td>{r.c.payoutMethod === 'paypal' ? <span className="pill">PayPal</span> : r.c.payoutMethod === 'stripe' ? <span className="pill">Stripe</span> : <span className="pill muted">등록 필요</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="two">
        <PayoutSettings creators={creators.map(c => ({ id: c.id, name: c.name, payoutMethod: c.payoutMethod, paypalEmail: c.paypalEmail ?? '' }))} stripe={stripeEnabled()} />
        <div className="panel">
          <h3>정산은 이렇게 진행됩니다</h3>
          <ol className="note" style={{ margin: 0, paddingLeft: '1.2em', display: 'grid', gap: 6 }}>
            <li>매달 1일, 지난달 구독료의 {Math.round(config.creatorShare * 100)}%를 재생 수대로 나눕니다.</li>
            <li>후원금은 들어오는 즉시 내 잔액에 쌓입니다. 은행 계좌(Stripe)를 연결했다면 바로 입금됩니다.</li>
            <li>잔액이 {usd(MIN_PAYOUT_CENTS).replace('.00', '')} 이상이면 등록한 곳으로 보내고, 미만이면 다음 달로 넘어갑니다.</li>
            <li>미국 거주자는 연말에 1099 세금 서류가 발행됩니다.</li>
          </ol>
          <Link href="/admin" className="admin-link">운영자 정산 도구 →</Link>
        </div>
      </div>
    </>
  );
}
