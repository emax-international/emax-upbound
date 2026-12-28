/**
 * Free-gift cart lines: how a gift line is linked to the item it came with.
 *
 * When an item with a gift is added (ProductForm / LandingProduct), the item
 * line gets `_free_gift_variant_id` (and, for gifts with sizes or colours,
 * `_free_gift_size_options`: every variant the gift can be swapped to), and
 * the gift line gets `_is_free_gift=true`. Same logic as findGiftLine in
 * CartMain (the original cart).
 */

type Attribute = {key: string; value?: string | null};

export type GiftableLine = {
  id: string;
  quantity: number;
  attributes?: Attribute[] | null;
  merchandise: {id: string};
};

export type GiftOptionEntry = {label: string; variantId: string; name?: string};

function attribute(line: {attributes?: Attribute[] | null}, key: string) {
  return line.attributes?.find((a) => a.key === key)?.value ?? null;
}

export function isGiftLine(line: {attributes?: Attribute[] | null}) {
  return attribute(line, '_is_free_gift') === 'true';
}

/** The variants the item's gift can be switched between (empty if none). */
export function giftOptionsOf(line: {attributes?: Attribute[] | null}): GiftOptionEntry[] {
  const raw = attribute(line, '_free_gift_size_options');
  if (!raw) return [];
  try {
    return JSON.parse(raw) as GiftOptionEntry[];
  } catch {
    return [];
  }
}

export function giftSizeChartOf(line: {attributes?: Attribute[] | null}) {
  return attribute(line, '_free_gift_size_chart_url');
}

/** The gift line that belongs to `line`, or null. */
export function findGiftLine<L extends GiftableLine>(line: L, allLines: L[]): L | null {
  const giftVariantId = attribute(line, '_free_gift_variant_id');
  if (!giftVariantId) return null;

  // All the variants this gift can be (it may have been swapped in the cart)
  const options = giftOptionsOf(line);
  const variantIds = options.length > 0 ? options.map((o) => o.variantId) : [giftVariantId];

  return (
    allLines.find((l) => isGiftLine(l) && variantIds.includes(l.merchandise.id)) ?? null
  );
}
