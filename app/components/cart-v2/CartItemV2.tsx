import {CartForm, Image, type OptimisticCartLine} from '@shopify/hydrogen';
import {Check, Gift, Loader2, Minus, Plus, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {Link, useFetcher} from 'react-router';
import type {CartApiQueryFragment} from 'types/storefrontapi.generated';
import {useAside} from '~/components/Aside';
import type {CartLayout} from '~/components/CartMain';
import {trackLine} from '~/components/CartLineItem';
import {giftOptionsOf, giftSizeChartOf} from '~/lib/cartGift';
import {cn} from '~/lib/utils';
import {useVariantUrl} from '~/lib/variants';

export type CartLineV2 = OptimisticCartLine<CartApiQueryFragment>;

/** "RM213.84" */
export function formatRM(amount: number | string) {
  const value = typeof amount === 'string' ? parseFloat(amount) : amount;
  return `RM${(Number.isFinite(value) ? value : 0).toFixed(2)}`;
}

/** Square checkbox from the design (black when ticked). */
export function CartCheckbox({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'size-5 shrink-0 rounded border flex items-center justify-center transition-colors disabled:opacity-40',
        checked ? 'bg-black border-black text-white' : 'bg-white border-neutral-400',
      )}
    >
      {checked && <Check className="size-3.5" strokeWidth={3} />}
    </button>
  );
}

/**
 * One item in the redesigned cart: tick box, image, title, "24 Cans |
 * Subscription", quantity and price, and its free gift (if any) below.
 */
export function CartItemV2({
  line,
  giftLine,
  layout,
  selected,
  onSelectedChange,
}: {
  line: CartLineV2;
  giftLine: CartLineV2 | null;
  layout: CartLayout;
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
}) {
  const {merchandise, sellingPlanAllocation, isOptimistic} = line;
  const {product, image, selectedOptions} = merchandise;
  const url = useVariantUrl(product.handle, selectedOptions);
  const {close} = useAside();
  const onNavigate = () => layout === 'aside' && close();

  const lineIds = giftLine ? [line.id, giftLine.id] : [line.id];
  const updating = useLinesUpdating(lineIds);

  const options = selectedOptions
    .filter((o) => o.value !== 'Default Title')
    .map((o) => o.value);
  const subtitle = [
    ...options,
    sellingPlanAllocation ? 'Subscription' : 'One-time purchase',
  ].join(' | ');

  return (
    <li className="py-4 border-b border-neutral-300">
      <div className="flex items-center gap-3">
        <CartCheckbox
          checked={selected}
          onChange={onSelectedChange}
          label={`Select ${product.title} for checkout`}
          disabled={!!isOptimistic}
        />
        <Link
          to={url}
          prefetch="intent"
          onClick={onNavigate}
          className="size-24 shrink-0 rounded-md bg-neutral-100 flex items-center justify-center overflow-hidden"
        >
          {image && (
            <Image
              data={image}
              alt={product.title}
              width={96}
              height={96}
              loading="lazy"
              className="object-contain w-full h-full"
            />
          )}
        </Link>
        <div className="flex-1 min-w-0 self-stretch flex flex-col justify-between gap-3">
          <div>
            <Link to={url} prefetch="intent" onClick={onNavigate}>
              <p className="font-bold leading-snug">{product.title}</p>
            </Link>
            <p className="text-sm text-mid-grey mt-0.5">{subtitle}</p>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <QuantityStepper
              line={line}
              giftLine={giftLine}
              layout={layout}
              subtitle={subtitle}
            />
            <LinePrice line={line} updating={updating || !!isOptimistic} />
          </div>
        </div>
      </div>

      {giftLine && <GiftBlockV2 giftLine={giftLine} mainLine={line} />}
    </li>
  );
}

function updateKey(lineIds: string[]) {
  return [CartForm.ACTIONS.LinesUpdate, ...lineIds].join('-');
}
function removeKey(lineIds: string[]) {
  return [CartForm.ACTIONS.LinesRemove, ...lineIds].join('-');
}

/** True while a quantity change or removal of these lines is in flight. */
function useLinesUpdating(lineIds: string[]) {
  const update = useFetcher({key: updateKey(lineIds)});
  const remove = useFetcher({key: removeKey(lineIds)});
  return update.state !== 'idle' || remove.state !== 'idle';
}

/** − qty + in a bordered box. At 1, − removes the item (and its gift). */
function QuantityStepper({
  line,
  giftLine,
  layout,
  subtitle,
}: {
  line: CartLineV2;
  giftLine: CartLineV2 | null;
  layout: CartLayout;
  subtitle: string;
}) {
  const lineIds = giftLine ? [line.id, giftLine.id] : [line.id];
  const {quantity, isOptimistic} = line;
  const busy = useLinesUpdating(lineIds) || !!isOptimistic;

  const withGift = (q: number) => [
    {id: line.id, quantity: q},
    ...(giftLine ? [{id: giftLine.id, quantity: q}] : []),
  ];

  const [confirmRemove, setConfirmRemove] = useState(false);

  const buttonClass =
    'size-8 flex items-center justify-center disabled:opacity-40 hover:bg-neutral-100';

  return (
    <div className="flex items-center rounded-md overflow-hidden border border-neutral-400 bg-white">
      {quantity <= 1 ? (
        <>
          <button
            type="button"
            aria-label="Remove item"
            disabled={busy}
            onClick={() => setConfirmRemove(true)}
            className={buttonClass}
          >
            <Minus className="size-3.5" />
          </button>
          {confirmRemove && (
            <RemoveItemDialog
              line={line}
              lineIds={lineIds}
              subtitle={subtitle}
              onClose={() => setConfirmRemove(false)}
              onRemove={() => trackLine('remove_from_cart', line, quantity, 0, layout)}
            />
          )}
        </>
      ) : (
        <CartForm
          fetcherKey={updateKey(lineIds)}
          route="/cart"
          action={CartForm.ACTIONS.LinesUpdate}
          inputs={{lines: withGift(quantity - 1)}}
        >
          <button
            type="submit"
            aria-label="Decrease quantity"
            disabled={busy}
            onClick={() => trackLine('remove_from_cart', line, 1, quantity - 1, layout)}
            className={buttonClass}
          >
            <Minus className="size-3.5" />
          </button>
        </CartForm>
      )}
      <span className="w-8 text-center text-sm" aria-live="polite">
        {busy ? <Loader2 className="size-3.5 animate-spin mx-auto" /> : quantity}
      </span>
      <CartForm
        fetcherKey={updateKey(lineIds)}
        route="/cart"
        action={CartForm.ACTIONS.LinesUpdate}
        inputs={{lines: withGift(quantity + 1)}}
      >
        <button
          type="submit"
          aria-label="Increase quantity"
          disabled={busy}
          onClick={() => trackLine('add_to_cart', line, 1, quantity + 1, layout)}
          className={buttonClass}
        >
          <Plus className="size-3.5" />
        </button>
      </CartForm>
    </div>
  );
}

/**
 * "Are you sure you want to delete this item?" — shown when − is pressed
 * at quantity 1. Remove submits on the same fetcher key as the stepper, so
 * the item shows its loading state while it goes.
 */
function RemoveItemDialog({
  line,
  lineIds,
  subtitle,
  onClose,
  onRemove,
}: {
  line: CartLineV2;
  lineIds: string[];
  subtitle: string;
  onClose: () => void;
  onRemove: () => void;
}) {
  const remover = useFetcher({key: removeKey(lineIds)});

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-9999 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="remove-item-title"
        className="bg-white w-full max-w-sm p-5 rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="remove-item-title" className="text-lg font-bold leading-snug">
            Are you sure you want to delete this item?
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 p-1 -m-1 hover:opacity-60"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-medium">{line.merchandise.product.title}</p>
            <p className="text-sm text-mid-grey mt-0.5">{subtitle}</p>
          </div>
          <p className="shrink-0">{formatRM(line.cost?.totalAmount?.amount ?? '0')}</p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            autoFocus
            onClick={onClose}
            className="h-11 rounded-md bg-black text-mint text-sm uppercase hover:bg-neutral-800"
          >
            Keep in cart
          </button>
          <button
            type="button"
            onClick={() => {
              onRemove();
              remover.submit(
                {
                  [CartForm.INPUT_NAME]: JSON.stringify({
                    action: CartForm.ACTIONS.LinesRemove,
                    inputs: {lineIds},
                  }),
                },
                {method: 'POST', action: '/cart'},
              );
              onClose();
            }}
            className="h-11 w-full rounded-md border border-neutral-400 text-sm uppercase hover:bg-neutral-100"
          >
            Remove item
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Line total, with the price before savings struck through: the
 * compare-at price, or for a subscription the normal one-time price.
 */
function LinePrice({line, updating}: {line: CartLineV2; updating: boolean}) {
  const total = parseFloat(line.cost?.totalAmount?.amount ?? '0');
  const unitCompareAt = parseFloat(line.cost?.compareAtAmountPerQuantity?.amount ?? '0');
  const unitRegular = line.sellingPlanAllocation
    ? parseFloat(line.merchandise.price?.amount ?? '0')
    : 0;
  const before = Math.max(unitCompareAt, unitRegular) * line.quantity;

  return (
    <p className={cn('flex items-baseline gap-2 transition-opacity', updating && 'opacity-50')}>
      {before > total + 0.004 && (
        <span className="text-sm text-mid-grey line-through">{formatRM(before)}</span>
      )}
      <span className="font-bold">{formatRM(total)}</span>
    </p>
  );
}

/**
 * The item's free gift: a black bar ("Free gift on 1st order" for a
 * subscription, "Free gift with your order" otherwise, as on the product
 * page) over a card with the gift, its value, and its size/colour picker.
 */
function GiftBlockV2({giftLine, mainLine}: {giftLine: CartLineV2; mainLine: CartLineV2}) {
  const {id, merchandise} = giftLine;
  const [pendingVariantId, setPendingVariantId] = useState<string | null>(null);
  const [showSizeChart, setShowSizeChart] = useState(false);

  useEffect(() => setPendingVariantId(null), [merchandise.id]);

  const heading = mainLine.sellingPlanAllocation
    ? 'Free gift on 1st order'
    : 'Free gift with your order';
  const options = giftOptionsOf(mainLine);
  const optionName = options[0]?.name ?? 'Size';
  const sizeChartUrl = giftSizeChartOf(mainLine);
  const activeVariantId = pendingVariantId ?? merchandise.id;
  const worth = merchandise.compareAtPrice ?? merchandise.price;
  const worthAmount = parseFloat(worth?.amount ?? '0');

  return (
    <div className="mt-3 ml-8">
      <p className="rounded-t-md bg-black text-mint text-[10px] font-bold uppercase tracking-wider px-3 py-1.5">
        {heading}
      </p>
      <div className="bg-neutral-100 p-3 flex gap-3">
        <div className="size-14 shrink-0 bg-white flex items-center justify-center overflow-hidden">
          {merchandise.image ? (
            <Image
              data={merchandise.image}
              alt={merchandise.product.title}
              width={56}
              height={56}
              className="object-contain w-full h-full"
            />
          ) : (
            <Gift className="size-5 text-mid-grey" aria-hidden />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wide">Free gift</p>
              <p className="text-sm font-bold uppercase leading-tight">
                {merchandise.product.title}
              </p>
            </div>
            <span className="text-[10px] uppercase text-mid-grey whitespace-nowrap">
              (Few units left)
            </span>
          </div>
          {worthAmount > 0 && (
            <p className="text-xs text-mid-grey mt-0.5">Worth {formatRM(worthAmount)}</p>
          )}

          {options.length > 0 && (
            <div className="flex items-center gap-1 mt-2 flex-wrap">
              <span className="text-xs text-mid-grey mr-1">{optionName}:</span>
              {options.map(({label, variantId}) => (
                <CartForm
                  key={variantId}
                  route="/cart"
                  action={CartForm.ACTIONS.LinesUpdate}
                  inputs={{lines: [{id, merchandiseId: variantId, quantity: giftLine.quantity}]}}
                >
                  <button
                    type="submit"
                    onClick={() => setPendingVariantId(variantId)}
                    aria-pressed={activeVariantId === variantId}
                    className={cn(
                      'text-xs min-w-6 h-6 px-1.5 border font-medium',
                      activeVariantId === variantId
                        ? 'border-black bg-black text-white'
                        : 'border-neutral-300 bg-white text-neutral-600 hover:border-neutral-500',
                    )}
                  >
                    {label}
                  </button>
                </CartForm>
              ))}
              {sizeChartUrl && (
                <button
                  type="button"
                  onClick={() => setShowSizeChart(true)}
                  className="ml-1 text-xs text-mid-grey underline underline-offset-2 hover:text-black"
                >
                  Size chart
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {showSizeChart &&
        sizeChartUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-9999 flex items-center justify-center bg-black/60 p-4"
            onClick={() => setShowSizeChart(false)}
          >
            <div className="relative bg-white max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setShowSizeChart(false)}
                aria-label="Close size chart"
                className="absolute -top-3 -right-3 bg-white rounded-full w-7 h-7 flex items-center justify-center shadow text-sm font-medium hover:bg-gray-100"
              >
                ✕
              </button>
              <img src={sizeChartUrl} alt="Size chart" className="w-full" />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
