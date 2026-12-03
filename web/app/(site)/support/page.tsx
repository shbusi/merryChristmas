// Gido Room is free. This page asks for support and says plainly where the money goes.
import Link from 'next/link';
import GiftPanel from '@/components/GiftPanel';
import SubscribeButtons from '@/components/SubscribeButtons';
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { getI18n } from '@/lib/i18n/server';
import { currentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const TIERS = ['personal', 'church'] as const;

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ sub?: string }> }) {
  const { sub } = await searchParams;
  const { t, money } = await getI18n();
  const user = await currentUser();
  const paypalPlans = { personal: config.paypal.planPersonal ?? null, church: config.paypal.planChurch ?? null };
  const demo = !stripeEnabled() || !paypalEnabled();
  const pct = Math.round(config.creatorShare * 100);
  return (
    <>
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow gold">{t('support.eyebrow')}</span>
          <div className="row"><h1>{t('pricing.title')}</h1>{demo && <span className="pill muted">{t('common.demo')}</span>}</div>
          <p className="lede">{t('pricing.lede')}</p>
        </div>
      </div>
      {sub === 'success' && <p className="banner" role="status">{t('pricing.thanks')}</p>}
      <section className="panel">
        <h2>{t('support.use.title')}</h2>
        <ul className="feat">
          <li>{t('support.use.1')}</li>
          <li>{t('support.use.2')}</li>
          <li>{t('pricing.share', { pct })}</li>
        </ul>
      </section>
      <GiftPanel stripe={stripeEnabled()} paypalClientId={paypalEnabled() ? config.paypal.clientId! : null} />
      <h2 className="support-h">{t('support.monthly')}</h2>
      <div className="plans">
        {TIERS.map(id => (
          <div key={id} className="panel">
            <h2>{t(`pricing.${id}.name`)}</h2>
            <p className="note">{t(`pricing.${id}.who`)}</p>
            <div className="price">{money(config.prices[id])}<small> {t('pricing.perMonth')}</small></div>
            <SubscribeButtons
              plan={id}
              stripe={stripeEnabled() && !!(id === 'personal' ? config.stripe.pricePersonal : config.stripe.priceChurch)}
              paypalClientId={paypalEnabled() && paypalPlans[id] ? config.paypal.clientId! : null}
              paypalPlanId={paypalPlans[id]}
              gate={!user ? 'signin' : id === 'church' && !user.churchId ? 'church' : null}
            />
          </div>
        ))}
      </div>
      <p className="note">{t('support.tip')} <Link href="/">{t('nav.sing')} →</Link></p>
      <p className="note">{t('support.cancel')} {t('pricing.currency')}</p>
      <p className="note">{t('support.tax')}</p>
    </>
  );
}
