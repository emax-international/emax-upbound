import type {AppLoadContext} from '@shopify/remix-oxygen';
import {CART_VARIANT_ATTRIBUTE, cartAbMode, resolveCartVariant} from '~/lib/cartAbTest';
import {findGiftLine, isGiftLine} from '~/lib/cartGift';
import {isVoucherLine, syncVoucherLine} from '~/lib/cartVoucher';

/**
 * "Checkout ticked items" for the redesigned cart (CartMainV2).
 *
 * Shopify checkout always takes a whole cart, so when only some items are
 * ticked we make a second cart with just those items (plus their free
 * gifts, the discount codes and the cart attributes) and send the customer
 * to its checkout. The main cart isn't touched, so the unticked items and,
 * if the checkout is abandoned, the ticked ones are all still there.
 *
 * The second cart's id is kept in the session. Once Shopify reports that
 * cart gone (it was turned into an order), reconcileSelectedCheckout takes
 * the bought items out of the main cart. If the checkout is never finished,
 * the record is dropped after PENDING_MAX_AGE and nothing is removed.
 */

const SESSION_KEY = 'selected_checkout';
// Shopify deletes unused carts after about 10 days; stop waiting before
// that, so an expired (not ordered) cart isn't mistaken for an order.
const PENDING_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

type PendingCheckout = {
  cartId: string;
  createdAt: number;
  /** Main-cart lines that went to checkout, with the quantity bought. */
  lines: {id: string; quantity: number}[];
};

export type SelectedCheckoutResult =
  | {ok: true; checkoutUrl: string}
  | {ok: false; error: string};

/**
 * Makes the checkout for the ticked items (`lineIds`: ids of item lines in
 * the main cart; their gifts come along automatically, the RM0 voucher line
 * is worked out again for the ticked items).
 */
export async function createSelectedCheckout(
  context: AppLoadContext,
  request: Request,
  lineIds: string[],
): Promise<SelectedCheckoutResult> {
  const cart = await context.cart.get();
  if (!cart?.id) return {ok: false, error: 'Your cart is empty.'};

  const allLines = cart.lines.nodes;
  const itemLines = allLines.filter((l) => !isGiftLine(l) && !isVoucherLine(l));
  const wanted = new Set(lineIds);
  const selected = itemLines.filter((l) => wanted.has(l.id));

  if (selected.length === 0) {
    return {ok: false, error: 'Select at least one item to check out.'};
  }
  // Everything ticked: the normal checkout for the whole cart
  if (selected.length === itemLines.length) {
    return {ok: true, checkoutUrl: cart.checkoutUrl};
  }

  const gifts = selected
    .map((line) => findGiftLine(line, allLines))
    .filter((line): line is NonNullable<typeof line> => !!line);
  const checkoutLines = [...selected, ...gifts];

  const variant = resolveCartVariant(request, cartAbMode(context.env));
  const attributes = (cart.attributes ?? [])
    .filter((a) => a.key !== CART_VARIANT_ATTRIBUTE)
    .map((a) => ({key: a.key, value: a.value ?? ''}));
  if (variant) attributes.push({key: CART_VARIANT_ATTRIBUTE, value: variant});
  attributes.push({key: '_partial_checkout', value: 'true'});

  let result = await context.cart.create({
    lines: checkoutLines.map((line) => ({
      merchandiseId: line.merchandise.id,
      quantity: line.quantity,
      ...(line.sellingPlanAllocation?.sellingPlan.id && {
        sellingPlanId: line.sellingPlanAllocation.sellingPlan.id,
      }),
      attributes: (line.attributes ?? []).map((a) => ({key: a.key, value: a.value ?? ''})),
    })),
    discountCodes: cart.discountCodes.filter((d) => d.applicable).map((d) => d.code),
    attributes,
    ...(cart.note ? {note: cart.note} : {}),
  });

  const created = result.cart;
  if (!created?.id || result.userErrors?.length) {
    console.error('[selected checkout] cartCreate failed', result.userErrors, result.errors);
    return {ok: false, error: "We couldn't start checkout. Please try again."};
  }

  // The RM0 voucher only if the ticked items qualify on their own
  result = await syncVoucherLine(context, result);
  const checkoutUrl = result.cart?.checkoutUrl ?? created.checkoutUrl;

  const pending: PendingCheckout = {
    cartId: created.id,
    createdAt: Date.now(),
    lines: checkoutLines.map((l) => ({id: l.id, quantity: l.quantity})),
  };
  context.session.set(SESSION_KEY, pending);

  return {ok: true, checkoutUrl};
}

const CHECKOUT_CART_STATUS_QUERY = `#graphql
  query SelectedCheckoutCartStatus($id: ID!) {
    cart(id: $id) {
      id
    }
  }
` as const;

/**
 * If a "checkout ticked items" order went through, removes what was bought
 * from the main cart (lowering quantities when more was added since).
 * Cheap when there's nothing pending (a session read). Never throws.
 */
export async function reconcileSelectedCheckout(context: AppLoadContext): Promise<void> {
  try {
    const pending = context.session.get(SESSION_KEY) as PendingCheckout | undefined;
    if (!pending?.cartId) return;

    if (Date.now() - pending.createdAt > PENDING_MAX_AGE) {
      context.session.unset(SESSION_KEY);
      return;
    }

    const {cart: checkoutCart} = await context.storefront.query(
      CHECKOUT_CART_STATUS_QUERY,
      {variables: {id: pending.cartId}, cache: context.storefront.CacheNone()},
    );
    // Still there: not ordered yet (in checkout, or abandoned)
    if (checkoutCart) return;

    context.session.unset(SESSION_KEY);

    const mainCart = await context.cart.get();
    if (!mainCart?.id) return;
    const current = new Map(mainCart.lines.nodes.map((l) => [l.id, l]));

    const removeIds: string[] = [];
    const updates: {id: string; quantity: number}[] = [];
    for (const bought of pending.lines) {
      const line = current.get(bought.id);
      if (!line) continue;
      const left = line.quantity - bought.quantity;
      if (left > 0) updates.push({id: line.id, quantity: left});
      else removeIds.push(line.id);
    }

    let result = null;
    if (updates.length > 0) result = await context.cart.updateLines(updates);
    if (removeIds.length > 0) result = await context.cart.removeLines(removeIds);
    if (result) await syncVoucherLine(context, result);
  } catch (error) {
    // Leave the record in place and try again on a later page load
    console.error('[selected checkout] reconcile failed', error);
  }
}
