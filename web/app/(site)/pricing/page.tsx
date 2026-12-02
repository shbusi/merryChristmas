import SubscribeButtons from '@/components/SubscribeButtons';
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { price } from '@/lib/display';

export const dynamic = 'force-dynamic';

const PLANS = [
  { id: 'personal' as const, name: '개인', who: '집에서, 혼자 또는 가족과', reco: false, features: ['모든 곡 무제한 찬양', '키 ±6 · 가이드 멜로디', '광고 없음'] },
  { id: 'church' as const, name: '교회 단체', who: '청년부 · 찬양팀 · 소그룹', reco: true, features: ['성도 전체 이용', '프로젝터 큰 화면 · OBS 방송 자막', 'YouTube · Facebook 직접 송출', '칸타타 편곡 의뢰 수수료 할인'] },
];

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ sub?: string }> }) {
  const { sub } = await searchParams;
  const paypalPlans = { personal: config.paypal.planPersonal ?? null, church: config.paypal.planChurch ?? null };
  const demo = !stripeEnabled() || !paypalEnabled();
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <div className="row"><h1>구독</h1>{demo && <span className="pill muted">데모 결제</span>}</div>
        <p className="lede">구독료의 절반은 그달에 불린 곡의 반주자와 작곡가에게 재생 수대로 돌아갑니다. 카드나 PayPal로 결제하고 언제든 해지할 수 있습니다.</p>
      </div>
      {sub === 'success' && <p className="banner" role="status">구독해 주셔서 감사합니다. 결제가 확인되면 바로 이용할 수 있습니다.</p>}
      <div className="plans">
        {PLANS.map(p => (
          <div key={p.id} className={`panel${p.reco ? ' plan-reco' : ''}`}>
            <div className="panel-head">
              <h2>{p.name}</h2>
              {p.reco && <span className="pill">교회 추천</span>}
            </div>
            <p className="note">{p.who}</p>
            <div className="price">{price(config.prices[p.id])}<small> / 월</small></div>
            <ul className="feat">{p.features.map(f => <li key={f}>{f}</li>)}<li>구독료의 50%가 크리에이터에게</li></ul>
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
