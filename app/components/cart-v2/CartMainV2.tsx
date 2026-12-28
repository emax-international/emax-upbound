import {useOptimisticCart} from '@shopify/hydrogen';
import {ChevronLeft, ChevronRight, Loader2, TicketPercent} from 'lucide-react';
import {useCallback, useMemo, useState} from 'react';
import {Link, useFetcher} from 'react-router';
import {useAside} from '~/components/Aside';
import type {CartMainProps} from '~/components/CartMain';
import {CartDiscounts} from '~/components/CartSummary';
import {CartVoucherLine} from '~/components/CartVoucherLine';
import {CartVoucherProgress, useCartUpdating} from '~/components/CartVoucherProgress';
import {Button} from '~/components/ui/button';
import {findGiftLine, isGiftLine} from '~/lib/cartGift';
import {isVoucherLine} from '~/lib/cartVoucher';
import {cn} from '~/lib/utils';
import {CartCheckbox, CartItemV2, formatRM, type CartLineV2} from './CartItemV2';

/**
 * The redesigned cart ("new" in the cart A/B test). Each item has a tick
 * box; only ticked items go to checkout (see ~/lib/cartSelectedCheckout.ts),
 * the rest stay in the cart. Free gifts follow their item.
 */
export function CartMainV2({
  layout,
  cart: originalCart,
  cartDiscounts = [],
  canUseRewards = false,
}: CartMainProps) {
  const cart = useOptimisticCart(originalCart);
  const [discountPanelOpen, setDiscountPanelOpen] = useState(false);
  const updating = useCartUpdating();

  const allLines = cart?.lines?.nodes ?? [];
  const itemLines = allLines.filter((l) => !isGiftLine(l) && !isVoucherLine(l));
  const voucherLines = allLines.filter(isVoucherLine);
  const giftOf = (line: CartLineV2) => findGiftLine(line, allLines);

  const itemIds = itemLines.map((l) => l.id);
  const {isSelected, setSelected, setAll, selectedIds} = useLineSelection(itemIds);
  const allSelected = itemLines.length > 0 && selectedIds.length === itemLines.length;
  const noneSelected = selectedIds.length === 0;

  // Total of the ticked items (and their gifts). With everything ticked,
  // the cart's own subtotal, as the original cart shows.
  const selectedTotal = useMemo((): {amount: string; currencyCode: string} | null => {
    if (allSelected) {
      const subtotal = cart?.cost?.subtotalAmount;
      return subtotal?.amount && subtotal.currencyCode
        ? {amount: subtotal.amount, currencyCode: subtotal.currencyCode}
        : null;
    }
    const lines = itemLines.filter((l) => selectedIds.includes(l.id));
    const sum = [...lines, ...lines.map(giftOf).filter(Boolean)].reduce(
      (acc, l) => acc + parseFloat(l?.cost?.totalAmount?.amount ?? '0'),
      0,
    );
    const currencyCode = cart?.cost?.subtotalAmount?.currencyCode ?? 'MYR';
    return {amount: sum.toFixed(2), currencyCode};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allSelected, selectedIds.join(), cart?.cost?.subtotalAmount?.amount, allLines]);

  if (itemLines.length === 0) return <CartEmptyV2 />;

  const appliedCodes =
    cart?.discountCodes?.filter((d) => d.applicable).map((d) => d.code) ?? [];

  return (
    <div
      className={cn(
        'relative flex flex-col',
        layout === 'aside' && 'h-[calc(100dvh-110px)]',
      )}
    >
      <ul className={cn(layout === 'aside' && 'flex-1 overflow-y-auto -mx-1 px-1')}>
        {itemLines.map((line) => (
          <CartItemV2
            key={line.id}
            line={line}
            giftLine={giftOf(line)}
            layout={layout}
            selected={isSelected(line.id)}
            onSelectedChange={(value) => setSelected(line.id, value)}
          />
        ))}
        {/* The RM50 voucher is worked out again for a partial checkout */}
        {allSelected &&
          voucherLines.map((line) => <CartVoucherLine key={line.id} line={line} />)}
      </ul>

      <div className="pt-4 space-y-3 bg-background">
        <CartVoucherProgress cart={cart} total={allSelected ? null : selectedTotal} />

        <button
          type="button"
          onClick={() => setDiscountPanelOpen(true)}
          className="w-full flex items-center gap-3 py-3 border-y border-neutral-300 text-left"
        >
          <span className="size-7 rounded-full bg-black text-white flex items-center justify-center shrink-0">
            <TicketPercent className="size-4" />
          </span>
          <span className="font-medium">Voucher / Discount</span>
          <span className="ml-auto text-sm text-mid-grey truncate max-w-[45%]">
            {appliedCodes.length > 0 ? appliedCodes.join(', ') : 'Select and enter code'}
          </span>
          <ChevronRight className="size-4 shrink-0" />
        </button>

        <div className="flex items-center gap-3">
          <CartCheckbox
            checked={allSelected}
            onChange={setAll}
            label="Select all items"
          />
          <span className="font-medium">ALL</span>
          <span
            className={cn(
              'ml-auto font-bold text-lg flex items-center gap-2 transition-opacity',
              updating && 'opacity-50',
            )}
            aria-busy={updating}
          >
            {updating && <Loader2 className="size-4 animate-spin" aria-label="Updating" />}
            {selectedTotal ? formatRM(selectedTotal.amount) : '-'}
          </span>
        </div>

        <CheckoutButton
          checkoutUrl={cart?.checkoutUrl}
          allSelected={allSelected}
          selectedIds={selectedIds}
          disabled={noneSelected}
        />
        <p className="typo-caption-responsive text-mid-grey text-center">
          Taxes and shipping calculated at checkout
        </p>
      </div>

      {discountPanelOpen && (
        <div className="absolute inset-0 z-10 bg-background flex flex-col">
          <button
            type="button"
            onClick={() => setDiscountPanelOpen(false)}
            className="flex items-center gap-2 py-3 border-b border-neutral-300 font-medium"
          >
            <ChevronLeft className="size-4" />
            Voucher / Discount
          </button>
          <div className="flex-1 overflow-y-auto py-4">
            <CartDiscounts
              discountCodes={cart?.discountCodes}
              availableDiscounts={cartDiscounts}
              canUseRewards={canUseRewards}
            />
          </div>
          <Button
            type="button"
            size="lg"
            variant="black-mint"
            className="rounded-none w-full"
            onClick={() => setDiscountPanelOpen(false)}
          >
            Done
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Goes to checkout: straight to the cart's checkout with everything ticked,
 * otherwise through /api/cart-checkout, which makes a checkout for the
 * ticked items only.
 */
function CheckoutButton({
  checkoutUrl,
  allSelected,
  selectedIds,
  disabled,
}: {
  checkoutUrl?: string;
  allSelected: boolean;
  selectedIds: string[];
  disabled: boolean;
}) {
  const fetcher = useFetcher<{error?: string}>({key: 'cart-selected-checkout'});
  const busy = fetcher.state !== 'idle';
  const className = 'rounded-md w-full uppercase tracking-wide';

  if (allSelected && checkoutUrl) {
    return (
      <a href={checkoutUrl} target="_self" className="block">
        <Button size="lg" variant="black-mint" className={cn(className, 'text-mint')}>
          Checkout
        </Button>
      </a>
    );
  }

  return (
    <fetcher.Form method="post" action="/api/cart-checkout">
      {selectedIds.map((id) => (
        <input key={id} type="hidden" name="lineId" value={id} />
      ))}
      <Button
        type="submit"
        size="lg"
        variant="black-mint"
        disabled={disabled || busy}
        className={cn(className, 'text-mint')}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : `Checkout (${selectedIds.length})`}
      </Button>
      {fetcher.data?.error && (
        <p className="text-xs text-red-500 mt-2 text-center">{fetcher.data.error}</p>
      )}
    </fetcher.Form>
  );
}

/**
 * Which items are ticked. Everything is ticked by default, new items too.
 * Un-ticking lasts while the page is open (also when moving between pages
 * of the site); a reload or a new visit starts with everything ticked.
 */
function useLineSelection(itemIds: string[]) {
  const [deselected, setDeselected] = useState<Set<string>>(() => new Set());

  const update = useCallback(
    (next: Set<string>) => {
      // Forget lines that are no longer in the cart
      setDeselected(new Set([...next].filter((id) => itemIds.includes(id))));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemIds.join()],
  );

  const selectedIds = itemIds.filter((id) => !deselected.has(id));

  return {
    selectedIds,
    isSelected: (id: string) => !deselected.has(id),
    setSelected: (id: string, value: boolean) => {
      const next = new Set(deselected);
      if (value) next.delete(id);
      else next.add(id);
      update(next);
    },
    setAll: (value: boolean) => update(value ? new Set() : new Set(itemIds)),
  };
}

function CartEmptyV2() {
  const {close} = useAside();
  return (
    <div className="text-center pt-6 space-y-4">
      <p>You haven&apos;t added anything to cart.</p>
      <Link to="/collections/all" onClick={close} prefetch="viewport" className="inline-block">
        <Button size="sm">Start Shopping</Button>
      </Link>
    </div>
  );
}
