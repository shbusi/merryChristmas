import SubscribeButtons from '@/components/SubscribeButtons';
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { getI18n } from '@/lib/i18n/server';
import { currentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PLANS = [
  { id: 'personal' as const, reco: false, features: ['pricing.personal.f1', 'pricing.personal.f2', 'pricing.personal.f3', 'pricing.personal.f4', 'pricing.personal.f5', 'pricing.personal.f6'] },
  { id: 'church' as const, reco: true, features: ['pricing.church.f1', 'pricing.church.f2', 'pricing.church.f3', 'pricing.church.f4', 'pricing.church.f5', 'pricing.church.f6'] },
];

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ sub?: string }> }) {
  const { sub } = await searchParams;
  const { t, money } = await getI18n();
  const user = await currentUser();
  const paypalPlans = { personal: config.paypal.planPersonal ?? null, church: config.paypal.planChurch ?? null };
  const demo = !stripeEnabled() || !paypalEnabled();
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <div className="row"><h1>{t('pricing.title')}</h1>{demo && <span className="pill muted">{t('common.demo')}</span>}</div>
        <p className="lede">{t('pricing.lede')}</p>
      </div>
      {sub === 'success' && <p className="banner" role="status">{t('pricing.thanks')}</p>}
      <div className="plans">
        {PLANS.map(p => (
          <div key={p.id} className={`panel${p.reco ? ' plan-reco' : ''}`}>
            <div className="panel-head">
              <h2>{t(`pricing.${p.id}.name`)}</h2>
              {p.reco && <span className="pill">{t('pricing.reco')}</span>}
            </div>
            <p className="note">{t(`pricing.${p.id}.who`)}</p>
            <div className="price">{money(config.prices[p.id])}<small> {t('pricing.perMonth')}</small></div>
            <ul className="feat">
              {p.features.map(f => <li key={f}>{t(f)}</li>)}
              <li>{t('pricing.share', { pct: Math.round(config.creatorShare * 100) })}</li>
            </ul>
            <SubscribeButtons
              plan={p.id}
              stripe={stripeEnabled() && !!(p.id === 'personal' ? config.stripe.pricePersonal : config.stripe.priceChurch)}
              paypalClientId={paypalEnabled() && paypalPlans[p.id] ? config.paypal.clientId! : null}
              paypalPlanId={paypalPlans[p.id]}
              gate={!user ? 'signin' : p.id === 'church' && !user.churchId ? 'church' : null}
            />
          </div>
        ))}
      </div>
      <p className="note">{t('pricing.currency')}</p>
    </>
  );
}
