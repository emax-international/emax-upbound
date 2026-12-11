type SelectedOption = {name: string; value: string};

export type GiftOption = {label: string; variantId: string; name: string};

/**
 * Picker entry for a free-gift variant. Prefers the Size option, else the
 * first real option (e.g. Color), so the cart never shows a raw variant GID.
 */
export function giftOption(
  variantId: string,
  selectedOptions: SelectedOption[] | undefined,
  fallbackLabel: string,
): GiftOption {
  const options = (selectedOptions ?? []).filter(
    (o) => o.value !== 'Default Title',
  );
  const option = options.find((o) => o.name === 'Size') ?? options[0];
  return {
    label: option?.value ?? fallbackLabel,
    variantId,
    name: option?.name ?? 'Option',
  };
}
