import type {
  CartDiscountOption,
  DiscountClass,
} from '~/graphql/admin/CartDiscountsQuery';

/**
 * Shopify's limits on codes in one order: up to 5 product/order discount
 * codes, and 1 shipping discount code.
 * https://help.shopify.com/en/manual/discounts/discount-combinations
 */
export const MAX_ORDER_PRODUCT_CODES = 5;
export const MAX_SHIPPING_CODES = 1;

const COMBINES_KEY: Record<DiscountClass, keyof CartDiscountOption['combinesWith']> = {
  PRODUCT: 'product',
  ORDER: 'order',
  SHIPPING: 'shipping',
};

/** A shipping discount (free shipping), as opposed to a product/order one. */
export const isShipping = (d: CartDiscountOption) =>
  d.classes.length > 0 && d.classes.every((c) => c === 'SHIPPING');

/**
 * Whether two code discounts may be used together: each one's
 * "Combinations" setting must allow every class of the other. A discount
 * whose classes are unknown (empty) never blocks: Shopify decides.
 */
export function canCombine(a: CartDiscountOption, b: CartDiscountOption): boolean {
  if (!a.classes.length || !b.classes.length) return true;
  return (
    b.classes.every((c) => a.combinesWith[COMBINES_KEY[c]]) &&
    a.classes.every((c) => b.combinesWith[COMBINES_KEY[c]])
  );
}

/**
 * Why `option` can't be added to the codes already `selected`, as a short
 * message for the voucher picker, or null if it can.
 */
export function combineConflict(
  option: CartDiscountOption,
  selected: CartDiscountOption[],
): string | null {
  const others = selected.filter((s) => s.code !== option.code);

  const clash = others.find((s) => !canCombine(option, s));
  if (clash) return `Can't be combined with ${clash.code}`;

  if (option.classes.length) {
    if (isShipping(option)) {
      if (others.filter(isShipping).length >= MAX_SHIPPING_CODES) {
        return 'Only 1 shipping discount can be used per order';
      }
    } else if (
      others.filter((s) => s.classes.length && !isShipping(s)).length >=
      MAX_ORDER_PRODUCT_CODES
    ) {
      return `Up to ${MAX_ORDER_PRODUCT_CODES} vouchers can be used per order`;
    }
  }
  return null;
}
