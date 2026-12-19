export function isProductionEnvironment() {
  return (
    process.env.PUBLIC_APP_ENV === 'production' ||
    process.env.NODE_ENV === 'production'
  );
}

type Tagged = {tags?: string[] | null};

function hasTag(product: Tagged | null | undefined, tag: string) {
  return !!product?.tags?.some((t) => t.toLowerCase() === tag);
}

export function isStagingProduct(product: Tagged) {
  return hasTag(product, 'staging');
}

/**
 * Tag for products that must be published to the storefront (so the site can
 * add them to the cart) but never browsed: the cart voucher product. They're
 * left out of collections and search, and their product page is a 404.
 */
export const HIDDEN_PRODUCT_TAG = 'hidden-voucher';

export function isHiddenProduct(product: Tagged | null | undefined) {
  return hasTag(product, HIDDEN_PRODUCT_TAG);
}

/**
 * Whether a product may appear in a product list: never when it's hidden,
 * and not in production when it's tagged `staging`.
 */
export function isListedProduct(product: Tagged | null | undefined) {
  if (isHiddenProduct(product)) return false;
  if (product && isProductionEnvironment() && isStagingProduct(product)) {
    return false;
  }
  return true;
}

/** A product connection without the products that mustn't be listed. */
export function filterListedProducts<T extends {nodes: Tagged[]}>(products: T): T {
  if (!products?.nodes) return products;
  return {...products, nodes: products.nodes.filter(isListedProduct)};
}
