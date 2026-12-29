import type {OptimisticCart} from '@shopify/hydrogen';
import {Loader2} from 'lucide-react';
import {Suspense} from 'react';
import {Await, useFetchers, useRouteLoaderData} from 'react-router';
import type {CartApiQueryFragment} from 'types/storefrontapi.generated';
import type {CartVoucherCampaign} from '~/lib/cartVoucher';
import {cn} from '~/lib/utils';
import type {RootLoader} from '~/root';

// Spend-and-get voucher promo, set up in Shopify admin as a
// `cart_voucher_campaign` metaobject (see ~/lib/cartVoucher.ts). This is
// display only: nothing is added to the cart or deducted from this order.
// Shopify Flow issues the real voucher code and emails it after the order,
// so each campaign's Flow rule must use the same amounts and dates.

const CURRENCY = 'MYR';

function formatRM(amount: number) {
  // Drop ".00" for whole amounts (RM50), keep cents otherwise (RM36.16)
  const fixed = amount.toFixed(2);
  return `RM${fixed.endsWith('.00') ? fixed.slice(0, -3) : fixed}`;
}

function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

type Money = {amount: string; currencyCode: string};

export function CartVoucherProgress({
  cart,
  total,
}: {
  cart: OptimisticCart<CartApiQueryFragment | null>;
  /** Amount to measure instead of the cart total (e.g. only ticked items). */
  total?: Money | null;
}) {
  const rootData = useRouteLoaderData<RootLoader>('root');
  if (!rootData?.cartVoucherCampaign) return null;

  return (
    <Suspense fallback={null}>
      <Await resolve={rootData.cartVoucherCampaign} errorElement={null}>
        {(campaign) =>
          campaign ? <VoucherCard cart={cart} total={total} campaign={campaign} /> : null
        }
      </Await>
    </Suspense>
  );
}

/**
 * True while any cart change (quantity, remove, discount, add to cart...) is
 * being sent or the cart is reloading after it. All of them post to the
 * /cart route (with or without a locale prefix).
 */
export function useCartUpdating() {
  return useFetchers().some(
    (f) => f.state !== 'idle' && /\/cart(\?|$)/.test(f.formAction ?? ''),
  );
}

function VoucherCard({
  cart,
  total: totalOverride,
  campaign,
}: {
  cart: OptimisticCart<CartApiQueryFragment | null>;
  total?: Money | null;
  campaign: CartVoucherCampaign;
}) {
  const updating = useCartUpdating();

  // Total after discounts. Shipping isn't in the cart, so it's never counted,
  // which should match a Flow condition on the order subtotal.
  const total = totalOverride ?? cart?.cost?.totalAmount;
  if (!total?.amount || total.currencyCode !== CURRENCY) return null;

  const spent = parseFloat(total.amount);
  const {minSpend, voucherValue} = campaign;
  const remaining = Math.max(0, minSpend - spent);
  const unlocked = remaining === 0;
  const progress = Math.min(100, (spent / minSpend) * 100);

  const message = fill(
    unlocked ? campaign.unlockedMessage : campaign.progressMessage,
    {remaining: formatRM(remaining), value: formatRM(voucherValue)},
  );

  return (
    <div
      className={cn(
        'border border-dashed p-3 space-y-2 transition-colors',
        unlocked ? 'border-secondary-green bg-mint/25' : 'border-neutral-400',
      )}
      aria-live="polite"
      aria-busy={updating}
    >
      <p
        className={cn(
          'text-sm font-bold flex items-center gap-2 transition-opacity',
          updating && 'opacity-50',
        )}
      >
        <span>{message}</span>
        {updating && (
          <Loader2 className="size-3.5 shrink-0 animate-spin" aria-label="Updating" />
        )}
      </p>
      {!unlocked && (
        <div
          className={cn(
            'h-1.5 w-full bg-neutral-200 overflow-hidden transition-opacity',
            updating && 'opacity-50 animate-pulse',
          )}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={minSpend}
          aria-valuenow={Math.min(spent, minSpend)}
        >
          <div className="h-full bg-black transition-all" style={{width: `${progress}%`}} />
        </div>
      )}
      <p className="typo-caption-responsive italic text-mid-grey">{campaign.note}</p>
    </div>
  );
}
