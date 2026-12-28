import {CartForm} from '@shopify/hydrogen';
import {Loader2, Truck} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {useFetcher} from 'react-router';
import type {CartApiQueryFragment} from 'types/storefrontapi.generated';
import {sameCode, useDiscountOptions} from '~/components/discounts/useDiscountOptions';
import {
  useIsLoggedIn,
  VoucherLoginPrompt,
} from '~/components/discounts/VoucherLoginPrompt';
import type {CartDiscountOption} from '~/graphql/admin/CartDiscountsQuery';
import {isShipping} from '~/lib/discountCombine';
import {formatVoucherDate} from '~/lib/rewards';
import {cn} from '~/lib/utils';
import {CartCheckbox} from './CartItemV2';

/** "RM25", "RM25.50" */
function formatRMShort(amount: string) {
  const value = parseFloat(amount);
  if (!Number.isFinite(value)) return `RM${amount}`;
  return `RM${Number.isInteger(value) ? value : value.toFixed(2)}`;
}

function minimumText(option: CartDiscountOption): string | null {
  if (!option.classes.length) return null;
  if (option.minSpend && parseFloat(option.minSpend) > 0) {
    return `Min. spend ${formatRMShort(option.minSpend)}`;
  }
  if (option.minQuantity && option.minQuantity > 0) {
    return `Min. ${option.minQuantity} item${option.minQuantity === 1 ? '' : 's'}`;
  }
  return 'No min. spend';
}

/**
 * "Select voucher / discount": the customer's shipping discounts and
 * vouchers as tick boxes, plus a box to type a code. Codes that can't be
 * used with the ticked ones (their "Combinations" setting in Shopify, or
 * Shopify's limit of 5 vouchers + 1 shipping discount) are greyed out with
 * the reason. Nothing changes on the cart until OK; Shopify still has the
 * final say, and any code it turns down is marked.
 */
export function VoucherPanelV2({
  discountCodes,
  availableDiscounts,
  canUseRewards,
  onClose,
}: {
  discountCodes?: CartApiQueryFragment['discountCodes'];
  availableDiscounts: CartDiscountOption[];
  canUseRewards: boolean;
  onClose: () => void;
}) {
  // What's on the cart when the panel opens is the starting selection.
  const [appliedCodes] = useState(
    () => discountCodes?.filter((d) => d.applicable).map((d) => d.code) ?? [],
  );
  const [selected, setSelected] = useState<string[]>(appliedCodes);
  const [rejected, setRejected] = useState<string[]>([]);
  const loggedIn = useIsLoggedIn();
  const [applyError, setApplyError] = useState<string | null>(null);

  const {options, isSelected, selectedOptions, conflictFor, checkCode, checking} =
    useDiscountOptions({
      appliedCodes,
      selectedCodes: selected,
      availableDiscounts,
      canLookup: canUseRewards,
    });

  const setChecked = (option: CartDiscountOption, checked: boolean) => {
    setApplyError(null);
    setRejected((r) => r.filter((c) => !sameCode(c, option.code)));
    setSelected((s) =>
      checked
        ? s.some((c) => sameCode(c, option.code))
          ? s
          : [...s, option.code]
        : s.filter((c) => !sameCode(c, option.code)),
    );
  };

  // A typed code: look it up, then tick it if it can be combined.
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState<string | null>(null);

  const submitTyped = (event: React.FormEvent) => {
    event.preventDefault();
    const code = typed.trim();
    if (!code) return;
    setTypedError(null);
    checkCode(
      code,
      (option) => {
        setChecked(option, true);
        setTyped('');
      },
      setTypedError,
    );
  };

  // OK: put the ticked codes on the cart, then close, unless Shopify
  // turned some down.
  const applier = useFetcher<{
    cart?: {discountCodes?: {code: string; applicable: boolean}[]} | null;
    warnings?: {message?: string}[];
    userErrors?: {message?: string}[];
  }>({key: 'cart-voucher-apply'});
  const submitted = useRef<string[] | null>(null);
  const applying = applier.state !== 'idle';

  const unchanged =
    selected.length === appliedCodes.length &&
    selected.every((c) => appliedCodes.some((a) => sameCode(a, c)));

  const onOk = () => {
    if (unchanged) return onClose();
    setApplyError(null);
    setRejected([]);
    submitted.current = selected;
    applier.submit(
      {
        [CartForm.INPUT_NAME]: JSON.stringify({
          action: CartForm.ACTIONS.DiscountCodesUpdate,
          inputs: {discountCodes: selected},
        }),
      },
      {method: 'POST', action: '/cart'},
    );
  };

  useEffect(() => {
    const codes = submitted.current;
    if (!codes || applier.state !== 'idle' || !applier.data) return;
    submitted.current = null;
    const result = applier.data;
    const onCart = result.cart?.discountCodes ?? [];
    const turnedDown = codes.filter(
      (code) => !onCart.some((d) => sameCode(d.code, code) && d.applicable),
    );
    if (!turnedDown.length) return onClose();

    setRejected(turnedDown);
    setApplyError(
      result.userErrors?.[0]?.message ??
        result.warnings?.[0]?.message ??
        (turnedDown.length === 1
          ? `${turnedDown[0]} isn't valid for your cart right now`
          : `${turnedDown.join(', ')} aren't valid for your cart right now`),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applier.state, applier.data]);

  const shippingOptions = options.filter(isShipping);
  const voucherOptions = options.filter((o) => !isShipping(o));

  const cardProps = (option: CartDiscountOption) => {
    const checked = isSelected(option.code);
    const conflict = conflictFor(option);
    const isRejected = rejected.some((c) => sameCode(c, option.code));
    return {
      option,
      checked,
      disabled: Boolean(conflict) || applying,
      note: isRejected ? "Not valid for your cart right now" : conflict,
      noteIsError: isRejected,
      onChange: (value: boolean) => setChecked(option, value),
    };
  };

  const count = selectedOptions.length;
  const summary = selectedOptions
    .map((o) => (isShipping(o) ? o.label : o.code))
    .join(' / ');

  return (
    // -inset-x-2 + px-2: also covers the cart list's scrollbar, which sits
    // just outside the cart's edge.
    <div className="absolute inset-y-0 -inset-x-2 px-3 pt-1 z-10 bg-background flex flex-col">
      <header className="flex items-center justify-between gap-4 py-3 border-b border-neutral-400">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to cart"
          className="shrink-0 hover:opacity-60 transition-opacity"
        >
          <BackArrowIcon className="h-9 w-auto" />
        </button>
        <h2 className="text-sm font-medium uppercase tracking-wide text-right">
          Select voucher / discount
        </h2>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain py-4 space-y-6">
        {canUseRewards && (
          <form onSubmit={submitTyped}>
            <div className="flex gap-2">
              <input
                type="text"
                value={typed}
                onChange={(e) => {
                  setTyped(e.target.value);
                  setTypedError(null);
                }}
                placeholder="Enter voucher code"
                aria-label="Voucher code"
                className="flex-1 min-w-0 h-10 rounded-md border border-neutral-400 px-3 text-sm uppercase placeholder:normal-case"
              />
              <button
                type="submit"
                disabled={!typed.trim() || checking}
                className="h-10 px-4 rounded-md bg-black text-mint text-sm uppercase disabled:opacity-40 flex items-center"
              >
                {checking ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  'Apply'
                )}
              </button>
            </div>
            {typedError && <p className="text-xs text-red-600 mt-1.5">{typedError}</p>}
          </form>
        )}

        {shippingOptions.length > 0 && (
          <section>
            <h3 className="text-sm font-bold mb-3">Shipping Discount</h3>
            <ul className="space-y-2">
              {shippingOptions.map((option) => (
                <ShippingCard key={option.code} {...cardProps(option)} />
              ))}
            </ul>
          </section>
        )}

        {voucherOptions.length > 0 && (
          <section className={cn(shippingOptions.length > 0 && 'border-t border-neutral-400 pt-4')}>
            <h3 className="text-sm font-bold mb-3">Voucher</h3>
            <ul className="space-y-2">
              {voucherOptions.map((option) => (
                <VoucherCard key={option.code} {...cardProps(option)} />
              ))}
            </ul>
          </section>
        )}

        {loggedIn === false ? (
          <VoucherLoginPrompt className="text-center py-8" />
        ) : (
          options.length === 0 &&
          loggedIn && (
            <p className="text-sm text-mid-grey text-center py-8">
              You don't have any vouchers yet.
            </p>
          )
        )}
      </div>

      <footer className="pt-3 border-t border-neutral-400 space-y-3">
        {applyError && <p className="text-xs text-red-600">{applyError}</p>}
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm shrink-0">
            {count} Voucher{count === 1 ? '' : 's'} / Discount{count === 1 ? '' : 's'} Selected
          </span>
          {count > 0 && (
            <span
              title={summary}
              className="min-w-0 truncate rounded-full bg-black text-mint text-[11px] font-bold uppercase px-3 py-1"
            >
              {summary}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onOk}
          disabled={applying}
          className="h-12 w-full rounded-md bg-black text-mint uppercase tracking-wide flex items-center justify-center hover:bg-neutral-800 disabled:opacity-60"
        >
          {applying ? <Loader2 className="size-4 animate-spin" /> : 'OK'}
        </button>
      </footer>
    </div>
  );
}

/** Back arrow from the design: a circle with a long arrow pointing left. */
function BackArrowIcon({className}: {className?: string}) {
  return (
    <svg
      viewBox="0 0 64 50"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
      className={className}
    >
      <circle cx="24.6895" cy="24.6895" r="24.1894" stroke="currentColor" />
      <path
        d="M63.7773 24.6914L63.7773 24.1914L16.3986 24.1914L16.3986 24.6914L16.3986 25.1914L63.7773 25.1914L63.7773 24.6914ZM16.045 24.3378C15.8497 24.5331 15.8497 24.8497 16.045 25.045L19.227 28.2269C19.4222 28.4222 19.7388 28.4222 19.9341 28.2269C20.1293 28.0317 20.1293 27.7151 19.9341 27.5198L17.1057 24.6914L19.9341 21.863C20.1293 21.6677 20.1293 21.3511 19.9341 21.1559C19.7388 20.9606 19.4222 20.9606 19.227 21.1559L16.045 24.3378Z"
        fill="currentColor"
      />
    </svg>
  );
}

type CardProps = {
  option: CartDiscountOption;
  checked: boolean;
  disabled: boolean;
  note: string | null;
  noteIsError: boolean;
  onChange: (checked: boolean) => void;
};

function CardNote({note, isError}: {note: string | null; isError: boolean}) {
  if (!note) return null;
  return (
    <p className={cn('text-[11px] mt-1.5', isError ? 'text-red-600' : 'text-mid-grey')}>
      {note}
    </p>
  );
}

function ShippingCard({option, checked, disabled, note, noteIsError, onChange}: CardProps) {
  const minimum = minimumText(option);
  return (
    <li
      className={cn(
        'rounded-md bg-neutral-100 p-3 flex items-center gap-3 transition-opacity',
        disabled && !checked && 'opacity-50',
      )}
    >
      <div className="size-14 shrink-0 rounded bg-white flex items-center justify-center">
        <Truck className="size-6" aria-hidden />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-bold uppercase leading-tight">{option.label}</p>
        {option.description && (
          <p className="text-xs font-medium mt-0.5">{option.description}</p>
        )}
        {minimum && <p className="text-[11px] text-mid-grey">{minimum}</p>}
        <CardNote note={note} isError={noteIsError} />
      </div>
      <CartCheckbox
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        label={`Use ${option.label}`}
      />
    </li>
  );
}

function VoucherCard({option, checked, disabled, note, noteIsError, onChange}: CardProps) {
  const [showTerms, setShowTerms] = useState(false);
  const minimum = minimumText(option);
  const expiry = formatVoucherDate(option.endsAt);

  return (
    <li
      className={cn(
        'rounded-md bg-neutral-100 p-4 transition-opacity',
        disabled && !checked && 'opacity-50',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-lg leading-tight">{option.label}</p>
          {(minimum || option.description) && (
            <p className="text-xs text-mid-grey mt-0.5">
              {minimum}
              {minimum && option.description && ' | '}
              {option.description && (
                <button
                  type="button"
                  onClick={() => setShowTerms((v) => !v)}
                  aria-expanded={showTerms}
                  className="text-blue-600 underline underline-offset-2"
                >
                  T&amp;C
                </button>
              )}
            </p>
          )}
        </div>
        <CartCheckbox
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          label={`Use voucher ${option.code}`}
        />
      </div>
      {showTerms && option.description && (
        <p className="text-xs text-mid-grey mt-2">{option.description}</p>
      )}
      <div className="flex items-center justify-between gap-2 mt-2">
        <span className="rounded-sm bg-black text-mint text-xs font-medium uppercase px-2 py-0.5">
          {option.code}
        </span>
        {expiry && <span className="text-xs text-mid-grey">Expires {expiry}</span>}
      </div>
      <CardNote note={note} isError={noteIsError} />
    </li>
  );
}
