import type {CartQueryDataReturn} from '@shopify/hydrogen';
import type {AppLoadContext} from '@shopify/remix-oxygen';
import {CART_VOUCHER_CAMPAIGNS_CMS_QUERY} from '~/graphql/cms/CartVoucherCampaignQuery';

/** The campaign the cart shows, with defaults filled in. */
export type CartVoucherCampaign = {
  id: string;
  minSpend: number;
  voucherValue: number;
  /** May contain {remaining} and {value}. */
  progressMessage: string;
  /** May contain {value}. */
  unlockedMessage: string;
  note: string;
  /** The RM0 voucher variant added to a qualifying cart, if one is set. */
  voucherVariantId: string | null;
};

const CURRENCY = 'MYR';

const DEFAULT_PROGRESS = "You're {remaining} away from a {value} cash voucher!";
const DEFAULT_UNLOCKED = "You've unlocked a {value} cash voucher!";
const DEFAULT_NOTE =
  'Your voucher will be emailed to you after your order is delivered.';

/** Marks the cart line the site added for the voucher (hidden in checkout). */
export const VOUCHER_LINE_ATTRIBUTE = '_is_voucher';

type LineWithAttributes = {
  attributes?: {key: string; value?: string | null}[] | null;
};

export function isVoucherLine(line: LineWithAttributes) {
  return !!line.attributes?.some(
    (a) => a.key === VOUCHER_LINE_ATTRIBUTE && a.value === 'true',
  );
}

/**
 * The campaign running now, or null. An entry runs when it's published,
 * "active" is on, minimum spend and voucher value are both above 0, and now
 * is between its start and end dates (an empty date means no limit on that
 * side). If several overlap, the one that started most recently wins.
 *
 * Shopify stores date_time values with the shop's time zone offset, so the
 * comparison is right whatever time zone the server runs in.
 */
export async function loadCartVoucherCampaign(
  context: AppLoadContext,
): Promise<CartVoucherCampaign | null> {
  const {cartVoucherCampaigns} = await context.storefront.query(
    CART_VOUCHER_CAMPAIGNS_CMS_QUERY,
    // Short cache so changes in Shopify admin show up within a minute or so
    {cache: context.storefront.CacheShort()},
  );

  const now = Date.now();
  const time = (value?: string | null) => {
    const t = value ? Date.parse(value) : NaN;
    return Number.isNaN(t) ? null : t;
  };

  const running = cartVoucherCampaigns.nodes
    .map((node) => ({
      node,
      start: time(node.startDate?.value),
      end: time(node.endDate?.value),
      minSpend: parseFloat(node.minSpend?.value ?? ''),
      voucherValue: parseFloat(node.voucherValue?.value ?? ''),
    }))
    .filter(
      (c) =>
        c.node.active?.value === 'true' &&
        c.minSpend > 0 &&
        c.voucherValue > 0 &&
        (c.start === null || c.start <= now) &&
        (c.end === null || now < c.end),
    )
    .sort((a, b) => (b.start ?? 0) - (a.start ?? 0));

  const pick = running[0];
  if (!pick) return null;

  const variant = pick.node.voucherProduct?.reference;

  return {
    id: pick.node.id,
    minSpend: pick.minSpend,
    voucherValue: pick.voucherValue,
    progressMessage: pick.node.progressMessage?.value?.trim() || DEFAULT_PROGRESS,
    unlockedMessage: pick.node.unlockedMessage?.value?.trim() || DEFAULT_UNLOCKED,
    note: pick.node.note?.value?.trim() || DEFAULT_NOTE,
    voucherVariantId: variant && 'id' in variant ? variant.id : null,
  };
}

type MutatedCart = {
  id: string;
  cost?: {totalAmount?: {amount: string; currencyCode: string} | null} | null;
  lines?: {
    nodes: (LineWithAttributes & {
      id: string;
      quantity: number;
      merchandise: {id?: string};
    })[];
  } | null;
};

/**
 * Run after every cart change: puts the voucher line in the cart when it
 * qualifies for the running campaign (total after discounts, shipping not
 * included, at least the minimum spend), and takes it out when it doesn't.
 * Only ever one voucher line, quantity 1.
 *
 * Returns the cart as it is after that, keeping the original change's
 * errors and warnings so the cart UI reports on what the customer did.
 * Never throws: if anything fails, the original result is returned.
 */
export async function syncVoucherLine(
  context: AppLoadContext,
  result: CartQueryDataReturn,
): Promise<CartQueryDataReturn> {
  const cart = result?.cart as MutatedCart | undefined | null;
  if (!cart?.id) return result;

  try {
    const lines = cart.lines?.nodes ?? [];
    const voucherLines = lines.filter(isVoucherLine);
    const hasOtherItems = lines.some((l) => !isVoucherLine(l));

    const campaign = await loadCartVoucherCampaign(context).catch(() => null);
    const variantId = campaign?.voucherVariantId;
    const total = cart.cost?.totalAmount;
    const qualifies =
      !!campaign &&
      !!variantId &&
      hasOtherItems &&
      total?.currencyCode === CURRENCY &&
      parseFloat(total.amount) >= campaign.minSpend;

    const keep = qualifies
      ? voucherLines.find((l) => l.merchandise.id === variantId && l.quantity === 1)
      : undefined;
    const removeIds = voucherLines.filter((l) => l !== keep).map((l) => l.id);

    let next = result;
    if (removeIds.length > 0) {
      next = await context.cart.removeLines(removeIds, {cartId: cart.id});
    }
    if (qualifies && !keep) {
      next = await context.cart.addLines(
        [
          {
            merchandiseId: variantId!,
            quantity: 1,
            attributes: [
              {key: VOUCHER_LINE_ATTRIBUTE, value: 'true'},
              // Shown under the line in checkout and on the order
              {key: 'Delivery', value: 'Emailed after your order is delivered'},
            ],
          },
        ],
        {cartId: cart.id},
      );
      if (next.userErrors?.length) {
        // e.g. the voucher product is unpublished or "sold out"
        console.error('[cart voucher] could not add voucher line', next.userErrors);
      }
    }

    if (next === result || !next?.cart) return result;
    return {
      ...next,
      errors: result.errors,
      userErrors: result.userErrors,
      warnings: result.warnings,
    };
  } catch (error) {
    console.error('[cart voucher] sync failed', error);
    return result;
  }
}
