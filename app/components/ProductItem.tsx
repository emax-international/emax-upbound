import { Image, Money } from '@shopify/hydrogen';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type {
  CollectionItemFragment,
  ProductItemFragment,
} from 'types/storefrontapi.generated';
import { cn } from '~/lib/utils';
import { useVariantUrl } from '~/lib/variants';
import { AddToCartButton } from './AddToCartButton';

function parseGiftValue(raw: string): string[] {
  const stripped = raw.trim().replace(/^'([\s\S]*)'$/, '$1');
  try {
    const parsed = JSON.parse(stripped);
    return Array.isArray(parsed) ? (parsed as string[]) : [parsed as string];
  } catch {
    try {
      const parsed = JSON.parse(stripped.replace(/'/g, '"'));
      return Array.isArray(parsed) ? (parsed as string[]) : [parsed as string];
    } catch {
      return raw.trim() ? [raw.trim()] : [];
    }
  }
}

type CardProduct = CollectionItemFragment | ProductItemFragment;
type CardImage = NonNullable<CardProduct['featuredImage']>;

/** Tag prefix for the card's label: a "label:Popular" tag shows "POPULAR". */
export const PRODUCT_LABEL_TAG_PREFIX = 'label:';

function productLabel(tags: string[] = []): string | null {
  const tag = tags.find((t) =>
    t.toLowerCase().startsWith(PRODUCT_LABEL_TAG_PREFIX),
  );
  return tag?.slice(PRODUCT_LABEL_TAG_PREFIX.length).trim() || null;
}

/** The featured image first, then the product's other images. */
function cardImages(product: CardProduct): CardImage[] {
  const all = product.images?.nodes ?? [];
  const featured = product.featuredImage;
  if (!featured) return all;
  return [featured, ...all.filter((img) => img.url !== featured.url)];
}

/**
 * The card's images. With a mouse: hovering shows the second image. On
 * touch screens (no hover): the images slide on their own every few
 * seconds while the card is on screen, with dots below. Respects
 * "reduce motion".
 */
function ProductCardImages({
  images,
  title,
  loading,
}: {
  images: CardImage[];
  title: string;
  loading?: 'eager' | 'lazy';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [autoSlide, setAutoSlide] = useState(false);
  const count = images.length;

  // Auto slide only on touch screens, while the card is visible
  useEffect(() => {
    if (count < 2 || !ref.current) return;
    const touch = window.matchMedia('(hover: none)');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!touch.matches || calm.matches) return;

    const observer = new IntersectionObserver(
      ([entry]) => setAutoSlide(entry.isIntersecting),
      {threshold: 0.5},
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [count]);

  useEffect(() => {
    if (!autoSlide) return;
    const timer = window.setInterval(
      () => setActive((i) => (i + 1) % count),
      3000,
    );
    return () => window.clearInterval(timer);
  }, [autoSlide, count]);

  if (!count) return null;

  return (
    <div ref={ref} className="relative">
      {images.map((img, i) => (
        <Image
          key={img.id ?? img.url}
          alt={img.altText || title}
          aspectRatio="400/520"
          data={img}
          loading={i === 0 ? loading : 'lazy'}
          sizes="(min-width: 45em) 400px, 100vw"
          aria-hidden={i === active ? undefined : true}
          className={cn(
            'transition-opacity duration-500',
            i > 0 && 'absolute inset-0 w-full h-full object-cover',
            i === 0 || i === active ? 'opacity-100' : 'opacity-0',
            // Mouse hover: show the 2nd image (Tailwind's hover only applies
            // on devices that can hover)
            i === 1 && active === 0 && 'group-hover/card:opacity-100',
          )}
        />
      ))}
      {autoSlide && (
        <div className="absolute bottom-3 inset-x-0 flex justify-center gap-1.5" aria-hidden>
          {images.map((img, i) => (
            <span
              key={img.id ?? img.url}
              className={cn(
                'size-1.5 rounded-full transition-colors',
                i === active ? 'bg-black' : 'bg-black/25',
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ProductItem({
  product,
  loading,
}: {
  product: CollectionItemFragment | ProductItemFragment;
  loading?: 'eager' | 'lazy';
}) {
  const variantUrl = useVariantUrl(product.handle);
  const image = product.featuredImage;
  const images = cardImages(product);
  const label = productLabel(product.tags);
  const compareAtPrice = parseFloat(
    product.compareAtPriceRange?.minVariantPrice?.amount ?? '0',
  );
  const price = parseFloat(product.priceRange.minVariantPrice.amount);
  const hasDiscount = compareAtPrice > price;
  const discountPercentage = parseFloat(
    (((compareAtPrice - price) / compareAtPrice) * 100).toFixed(0),
  );
  const soldOut = !product?.selectedOrFirstAvailableVariant?.availableForSale;

  const freeGiftRaw = product?.selectedOrFirstAvailableVariant?.freeGift?.value ?? null;
  const giftVariantId = freeGiftRaw ? (parseGiftValue(freeGiftRaw)[0] ?? null) : null;

  return (
    <div className="product-item flex flex-col gap-5 text-center max-w-[400px]">
      <Link
        className="flex-1 group/card"
        key={product.id}
        prefetch="intent"
        to={variantUrl}
      >
        <div className="space-y-4">
          {image && (
            <div className="relative rounded-3xl overflow-clip">
              <ProductCardImages
                images={images}
                title={product.title}
                loading={loading}
              />
              {/* Label from a "label:" product tag, e.g. label:Popular */}
              {label && (
                <span
                  className={cn(
                    'absolute top-4 left-4 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide',
                    label.toLowerCase() === 'new' ? 'bg-white text-black' : 'bg-mint text-black',
                  )}
                >
                  {label}
                </span>
              )}
              {/* discount / sold out */}
              <div className="absolute top-6 right-6">
                {soldOut ? (
                  <p className="typo-body-l text-neutral">Sold Out</p>
                ) : hasDiscount ? (
                  <p className="typo-body-l text-orange">
                    {discountPercentage}% Off
                  </p>
                ) : null}
              </div>
            </div>
          )}
          <div className="space-y-2 flex-1">
            <p className="typo-body-l font-semibold">{product.title}</p>
            <p className="text-mid-grey">{product.productType}</p>
            <div className="flex justify-center gap-3">
              {hasDiscount && (
                <h3 className="typo-body-l line-through">
                  RM
                  <Money
                    data={product.compareAtPriceRange.minVariantPrice}
                    withoutCurrency
                    className="inline"
                  />
                </h3>
              )}
              <h3 className={cn('typo-body-l', hasDiscount && 'text-orange')}>
                RM
                <Money
                  data={product.priceRange.minVariantPrice}
                  withoutCurrency
                  className="inline"
                />
              </h3>
            </div>
          </div>
        </div>
      </Link>
      <AddToCartButton
        size="sm"
        buttonClassName="hover:bg-black hover:text-mint"
        disabled={soldOut}
        lines={
          soldOut
            ? []
            : [
                ...(giftVariantId
                  ? [{
                      merchandiseId: giftVariantId,
                      quantity: 1,
                      attributes: [{key: '_is_free_gift', value: 'true'}],
                    }]
                  : []),
                {
                  merchandiseId: product?.selectedOrFirstAvailableVariant?.id ?? '',
                  quantity: 1,
                  ...(giftVariantId
                    ? {attributes: [{key: '_free_gift_variant_id', value: giftVariantId}]}
                    : {}),
                },
              ]
        }
        productData={product}
        quantity={1}
        page="Product List Page"
      >
        {soldOut ? 'Sold Out' : 'Add to cart'}
      </AddToCartButton>
    </div>
  );
}
