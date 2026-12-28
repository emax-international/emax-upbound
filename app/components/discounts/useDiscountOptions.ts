import {useEffect, useMemo, useRef, useState} from 'react';
import {useFetcher} from 'react-router';
import type {CartDiscountOption} from '~/graphql/admin/CartDiscountsQuery';
import {combineConflict} from '~/lib/discountCombine';
import type {DiscountCodeLookup} from '~/lib/rewards';

export const sameCode = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A code we know nothing about: never greyed out, Shopify decides. */
export function unknownOption(code: string): CartDiscountOption {
  return {
    code,
    label: code,
    description: null,
    endsAt: null,
    classes: [],
    combinesWith: {product: true, order: true, shipping: true},
    minSpend: null,
    minQuantity: null,
  };
}

function mergeOptions(list: CartDiscountOption[], more: CartDiscountOption[]) {
  const merged = [...list];
  for (const option of more) {
    if (!merged.some((o) => sameCode(o.code, option.code))) merged.push(option);
  }
  return merged;
}

function lookupUrl(codes: string[]) {
  return `/api/discount-code?${new URLSearchParams(codes.map((c) => ['code', c]))}`;
}

/**
 * The voucher options for a cart, and which can be combined. Shared by the
 * original cart (codes apply straight away) and the new cart's voucher
 * panel (codes are ticked, then applied on OK).
 *
 * - `appliedCodes`: codes on the cart. Those not in the customer's voucher
 *   list are looked up through /api/discount-code so they're checked too.
 * - `selectedCodes`: the codes other options are checked against (the
 *   applied ones, or the ticked ones in the panel).
 * - `checkCode`: for a typed code: looks it up, then calls `onOk` if it can
 *   be used with the selected codes, or `onError` with the reason.
 */
export function useDiscountOptions({
  appliedCodes,
  selectedCodes,
  availableDiscounts,
  canLookup,
}: {
  appliedCodes: string[];
  selectedCodes: string[];
  availableDiscounts: CartDiscountOption[];
  canLookup: boolean;
}) {
  const [extraOptions, setExtraOptions] = useState<CartDiscountOption[]>([]);

  const known = useMemo(
    () => mergeOptions(availableDiscounts, extraOptions),
    [availableDiscounts, extraOptions],
  );
  const options = useMemo(
    () =>
      mergeOptions(
        known,
        selectedCodes
          .filter((c) => !known.some((o) => sameCode(o.code, c)))
          .map(unknownOption),
      ),
    [known, selectedCodes],
  );

  const optionOf = (code: string) => options.find((o) => sameCode(o.code, code));
  const isSelected = (code: string) => selectedCodes.some((c) => sameCode(c, code));
  const selectedOptions = selectedCodes
    .map(optionOf)
    .filter((o): o is CartDiscountOption => Boolean(o));

  /** Why `option` can't be added to the selected codes, or null. */
  const conflictFor = (option: CartDiscountOption) =>
    isSelected(option.code) ? null : combineConflict(option, selectedOptions);

  // Applied codes we know nothing about yet
  const appliedLookup = useFetcher<DiscountCodeLookup>();
  const unknownApplied = appliedCodes
    .filter((c) => !known.some((o) => sameCode(o.code, c)))
    .join('\n');
  useEffect(() => {
    if (canLookup && unknownApplied) {
      appliedLookup.load(lookupUrl(unknownApplied.split('\n')));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canLookup, unknownApplied]);
  useEffect(() => {
    const found = appliedLookup.data?.discounts;
    if (found?.length) setExtraOptions((list) => mergeOptions(list, found));
  }, [appliedLookup.data]);

  // A typed code
  const codeLookup = useFetcher<DiscountCodeLookup>();
  const pending = useRef<{
    code: string;
    onOk: (option: CartDiscountOption) => void;
    onError: (message: string) => void;
  } | null>(null);

  const decide = (
    option: CartDiscountOption,
    onOk: (option: CartDiscountOption) => void,
    onError: (message: string) => void,
  ) => {
    const conflict = conflictFor(option);
    if (conflict) onError(conflict);
    else onOk(option);
  };

  const checkCode = (
    code: string,
    onOk: (option: CartDiscountOption) => void,
    onError: (message: string) => void,
  ) => {
    const option = optionOf(code);
    if (option) return decide(option, onOk, onError);
    if (!canLookup) return onOk(unknownOption(code));
    pending.current = {code, onOk, onError};
    codeLookup.load(lookupUrl([code]));
  };

  useEffect(() => {
    const request = pending.current;
    if (!request || codeLookup.state !== 'idle' || !codeLookup.data) return;
    pending.current = null;
    const {code, onOk, onError} = request;
    const {discounts, notFound, inactive} = codeLookup.data;
    if (notFound.some((c) => sameCode(c, code))) {
      return onError("We couldn't find that code");
    }
    if (inactive.some((c) => sameCode(c, code))) {
      return onError("This code has expired or isn't active yet");
    }
    // In neither list means the lookup failed: let Shopify decide.
    const option = discounts.find((d) => sameCode(d.code, code)) ?? unknownOption(code);
    setExtraOptions((list) => mergeOptions(list, [option]));
    decide(option, onOk, onError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeLookup.state, codeLookup.data]);

  return {
    options,
    optionOf,
    isSelected,
    selectedOptions,
    conflictFor,
    checkCode,
    checking: codeLookup.state !== 'idle',
  };
}
