import {data, type LoaderFunctionArgs} from '@shopify/remix-oxygen';
import {
  getRewardsCustomer,
  lookupDiscountCodes,
  type DiscountCodeLookup,
} from '~/lib/rewards';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-cache, no-store, must-revalidate',
};

const MAX_CODES = 10;

/**
 * GET /api/discount-code?code=A&code=B — the type and "Combinations"
 * setting of discount codes, so the cart's voucher picker can check a typed
 * code (or one already on the cart) against the others before applying it.
 *
 * Open only to customers who can use rewards, the same ones the cart shows
 * the code box to. Anyone else gets empty lists, and Shopify decides when
 * the code is applied.
 */
export async function loader({request, context}: LoaderFunctionArgs) {
  const empty: DiscountCodeLookup = {discounts: [], notFound: [], inactive: []};

  const codes = [
    ...new Set(
      new URL(request.url).searchParams
        .getAll('code')
        .map((c) => c.trim())
        .filter((c) => c && c.length <= 255),
    ),
  ].slice(0, MAX_CODES);
  if (!codes.length) return data(empty, {headers: NO_STORE_HEADERS});

  const customer = await getRewardsCustomer(context);
  if (!customer?.isEligible) return data(empty, {headers: NO_STORE_HEADERS});

  const result = await lookupDiscountCodes(context, codes);
  return data(result, {headers: NO_STORE_HEADERS});
}
