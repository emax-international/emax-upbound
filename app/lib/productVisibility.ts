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

type PageInfo = {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor?: string | null;
  endCursor?: string | null;
};

type ProductConnection = {nodes: Tagged[]; pageInfo: PageInfo};

/** What getPaginationVariables() returns. */
type PaginationVariables =
  | {first: number; endCursor?: string | null}
  | {last: number; startCursor?: string | null};

/** Most Storefront requests one page load may make while filling a page. */
const MAX_PAGE_FETCHES = 5;

/**
 * One page of a paginated product list with the unlisted products (hidden /
 * staging) left out, still holding a full page where possible.
 *
 * Products are hidden after Shopify returns them, so a page of 8 could come
 * back with 2 left, or none, while Shopify still reports a next page; the
 * "Load more" button then led to an empty "No products found" page. Here,
 * when a page comes back short, the next batch is fetched (up to
 * MAX_PAGE_FETCHES) until there's a full page or no more products. Once the
 * page is full, one more batch is looked at, so "Load more" only shows when
 * a listable product really comes next.
 *
 * `fetchPage` runs the query with the given pagination variables and returns
 * its product connection (or null, e.g. when the collection doesn't exist).
 */
export async function fetchListedProducts<C extends ProductConnection>(
  pagination: PaginationVariables,
  fetchPage: (variables: PaginationVariables) => Promise<C | null | undefined>,
): Promise<C | null> {
  const backward = 'last' in pagination;
  const pageSize = backward ? pagination.last : pagination.first;

  let variables = pagination;
  let first: C | null = null;
  let nodes: C['nodes'] = [];
  // The far edge of the page (the "Load more" side when going forward)
  let edgeMore = false;
  let edgeCursor: string | null | undefined;
  let filled = false;

  for (let fetches = 0; fetches < MAX_PAGE_FETCHES; fetches++) {
    const page = await fetchPage(variables);
    if (!page) break;
    first ??= page;

    const listed = page.nodes.filter(isListedProduct);
    const more = backward
      ? page.pageInfo.hasPreviousPage
      : page.pageInfo.hasNextPage;
    const cursor = backward
      ? page.pageInfo.startCursor
      : page.pageInfo.endCursor;

    if (filled) {
      // Look-ahead batch: only checks that something listable comes next.
      // If so, the page ends where it was; if the batch is all hidden, the
      // page's edge moves past it so "Load more" never leads to nothing.
      if (listed.length > 0) break;
      edgeMore = more;
      edgeCursor = cursor ?? edgeCursor;
    } else {
      // Going back, each batch comes before the products already found
      nodes = backward ? [...listed, ...nodes] : [...nodes, ...listed];
      edgeMore = more;
      edgeCursor = cursor;
      if (nodes.length >= pageSize) filled = true;
    }

    if (!more || !cursor) break;
    variables = backward
      ? {last: pageSize, startCursor: cursor}
      : {first: pageSize, endCursor: cursor};
  }

  if (!first) return null;

  // The near edge (where the user came from) stays as the first batch had it
  const pageInfo: Partial<PageInfo> = backward
    ? {hasPreviousPage: edgeMore, startCursor: edgeCursor}
    : {hasNextPage: edgeMore, endCursor: edgeCursor};

  return {...first, nodes, pageInfo: {...first.pageInfo, ...pageInfo}} as C;
}
