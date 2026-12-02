'use client';
import { useEffect, useState } from 'react';

// Minimal typing for the parts of the PayPal JS SDK we use.
export type PayPalButtonsConfig = {
  style?: Record<string, string | number | boolean>;
  createOrder?: () => Promise<string>;
  createSubscription?: (data: unknown, actions: { subscription: { create: (o: { plan_id: string }) => Promise<string> } }) => Promise<string>;
  onApprove: (data: { orderID?: string; subscriptionID?: string }) => Promise<void>;
  onError?: (err: unknown) => void;
};
type PayPalNS = { Buttons: (c: PayPalButtonsConfig) => { render: (el: HTMLElement) => Promise<void>; close: () => void } };
declare global { interface Window { paypal?: PayPalNS } }

/**
 * Load the PayPal SDK once per page. Tips use intent=capture; subscriptions need
 * vault=true&intent=subscription, so the two never share a page.
 */
export function usePayPalSdk(clientId: string | null, mode: 'capture' | 'subscription') {
  const [sdk, setSdk] = useState<PayPalNS | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!clientId) return;
    if (window.paypal) { setSdk(window.paypal); return }
    const s = document.createElement('script');
    const q = new URLSearchParams({ 'client-id': clientId, currency: 'USD', components: 'buttons' });
    if (mode === 'subscription') { q.set('vault', 'true'); q.set('intent', 'subscription') }
    s.src = `https://www.paypal.com/sdk/js?${q}`;
    s.async = true;
    s.onload = () => setSdk(window.paypal ?? null);
    s.onerror = () => setFailed(true);
    document.head.appendChild(s);
  }, [clientId, mode]);
  return { sdk, failed };
}
