import SubscribeButtons from '@/components/SubscribeButtons';
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { usd } from '@/lib/fees';

export const dynamic = 'force-dynamic';

const PLANS = [
  { id: 'personal' as const, name: '개인', features: ['모든 곡 무제한 찬양', '키 ±6 · 가이드 멜로디', '광고 없음', '구독료의 50%가 크리에이터에게'] },
  { id: 'church' as const, name: '교회 단체', features: ['성도 전체 이용', '예배·소그룹용 큰 화면 모드', '칸타타 편곡 의뢰 수수료 할인', '구독료의 50%가 크리에이터에게'] },
];

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ sub?: string }> }) {
  const { sub } = await searchParams;
  const paypalPlans = { personal: config.paypal.planPersonal ?? null, church: config.paypal.planChurch ?? null };
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h1>구독</h1>
        <p className="lede">카드(Stripe) 또는 PayPal로 구독할 수 있습니다. 구독료의 절반은 그달에 불린 곡의 크리에이터에게 재생 수대로 돌아갑니다.</p>
      </div>
      {sub === 'success' && <p className="banner">구독해 주셔서 감사합니다. 결제가 확인되면 바로 이용할 수 있습니다.</p>}
      <div className="plans">
        {PLANS.map(p => (
          <div key={p.id} className="panel">
            <h2>{p.name}</h2>
            <div className="price">{usd(config.prices[p.id])}<small> / 월</small></div>
            <ul className="feat">{p.features.map(f => <li key={f}>{f}</li>)}</ul>
            <SubscribeButtons
              plan={p.id}
              stripe={stripeEnabled() && !!(p.id === 'personal' ? config.stripe.pricePersonal : config.stripe.priceChurch)}
              paypalClientId={paypalEnabled() && paypalPlans[p.id] ? config.paypal.clientId! : null}
              paypalPlanId={paypalPlans[p.id]}
            />
          </div>
        ))}
      </div>
    </>
  );
}
