import {useEffect, useState} from 'react';
import {useRouteLoaderData} from 'react-router';
import type {RootLoader} from '~/root';

/**
 * Cart A/B test: the original cart vs the redesigned one (CartMainV2).
 *
 * The CART_AB_MODE env var decides who sees what:
 *   - 'split': each visitor is put in one version at random, 50/50, and
 *     stays in it for 30 days (the `ab_cart` cookie)
 *   - 'new' / 'original': everyone sees that version
 *   - missing or anything else: 'original', so the redesign is never shown
 *     by accident
 *
 * For QA, `?cart_ui=new` or `?cart_ui=original` on any page puts this browser
 * in that version whatever the mode (the `ab_cart_forced` cookie), until
 * `?cart_ui=reset`.
 */
export const CART_VARIANTS = ['original', 'new'] as const;
export type CartVariant = (typeof CART_VARIANTS)[number];

export type CartAbMode = 'split' | 'new' | 'original';

const COOKIE = 'ab_cart';
const FORCED_COOKIE = 'ab_cart_forced';
const QUERY_PARAM = 'cart_ui';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

/** Cart attribute that carries the version onto the order (hidden in checkout). */
export const CART_VARIANT_ATTRIBUTE = '_ab_cart_variant';

function isCartVariant(value: unknown): value is CartVariant {
  return CART_VARIANTS.includes(value as CartVariant);
}

function readCookie(cookieHeader: string, name: string) {
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function cartAbMode(env: Env): CartAbMode {
  const mode = env.CART_AB_MODE;
  return mode === 'split' || mode === 'new' ? mode : 'original';
}

/**
 * The version for a request, from its URL and cookies, or null when the
 * visitor is in the split and hasn't been assigned yet (the browser does
 * that, see useCartVariant). Used by the root loader for the server render
 * and by the cart actions to tag the cart.
 */
export function resolveCartVariant(
  request: Request,
  mode: CartAbMode,
): CartVariant | null {
  const forcedParam = new URL(request.url).searchParams.get(QUERY_PARAM);
  if (forcedParam === 'reset') return mode === 'split' ? null : mode;
  if (isCartVariant(forcedParam)) return forcedParam;

  const cookies = request.headers.get('Cookie') ?? '';
  const forced = readCookie(cookies, FORCED_COOKIE);
  if (isCartVariant(forced)) return forced;

  if (mode !== 'split') return mode;
  const assigned = readCookie(cookies, COOKIE);
  return isCartVariant(assigned) ? assigned : null;
}

/**
 * The version to save on the cart (CART_VARIANT_ATTRIBUTE), or null when the
 * test isn't running. Only tagged in 'split' mode, so orders placed before or
 * after the test aren't counted in it (the checkout pixel reports every
 * tagged order to GA4).
 */
export function cartVariantForOrder(request: Request, env: Env) {
  const mode = cartAbMode(env);
  return mode === 'split' ? resolveCartVariant(request, mode) : null;
}

function writeCookie(name: string, value: string, maxAge: number) {
  document.cookie = `${name}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax; Secure`;
}

/**
 * The cart version to render. Starts from the server's answer so the first
 * render matches; in the browser it applies ?cart_ui and, for a visitor in
 * the split with no version yet, assigns one (and reports it to GA4).
 */
export function useCartVariant(): CartVariant {
  const data = useRouteLoaderData<RootLoader>('root');
  const mode = data?.cartAb?.mode ?? 'original';
  const [variant, setVariant] = useState<CartVariant | null>(
    data?.cartAb?.variant ?? null,
  );

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get(QUERY_PARAM);
    if (param === 'reset') {
      writeCookie(FORCED_COOKIE, '', 0);
      writeCookie(COOKIE, '', 0);
    } else if (isCartVariant(param)) {
      writeCookie(FORCED_COOKIE, param, MAX_AGE);
      setVariant(param);
      return;
    }

    const forced = readCookie(document.cookie, FORCED_COOKIE);
    if (isCartVariant(forced)) return setVariant(forced);
    if (mode !== 'split') return setVariant(mode);

    const existing = readCookie(document.cookie, COOKIE);
    if (isCartVariant(existing)) return setVariant(existing);

    const assigned = CART_VARIANTS[Math.floor(Math.random() * CART_VARIANTS.length)];
    writeCookie(COOKIE, assigned, MAX_AGE);
    setVariant(assigned);
    pushCartAbEvent('cart_ab_assigned', assigned);
  }, [mode]);

  return variant ?? 'original';
}

/** GA4/GTM event tagged with the cart version (e.g. cart_ab_assigned). */
export function pushCartAbEvent(event: string, variant: CartVariant) {
  if (typeof window === 'undefined') return;
  const w = window as unknown as {dataLayer?: unknown[]};
  w.dataLayer = w.dataLayer || [];
  w.dataLayer.push({event, ab_test: 'cart_redesign', cart_variant: variant});
}

