import {Suspense} from 'react';
import {Await, Link} from 'react-router';
import type {CollectionTabsQuery} from 'types/storefrontapi.generated';
import {cn} from '~/lib/utils';

// Shopify's own collections that aren't a product category
const HIDDEN_COLLECTION_HANDLES = ['all', 'frontpage'];

/**
 * "Stay Upbound" and the collection tabs: ALL (/collections/all), then
 * every collection that has products, in Shopify's order. Each tab is its
 * collection's page, so links and search results keep working; moving
 * between them keeps the scroll position.
 */
export function CollectionTabs({
  collections,
  activeHandle,
}: {
  collections: Promise<CollectionTabsQuery | null>;
  // 'all' on /collections/all
  activeHandle: string;
}) {
  return (
    <div className="flex flex-col items-center gap-6 my-10 md:my-12">
      <h1 className="text-3xl md:text-4xl">
        Stay <span className="font-bold">Upbound</span>
      </h1>
      <nav aria-label="Collections" className="flex flex-wrap justify-center gap-2">
        <Tab to="/collections/all" active={activeHandle === 'all'}>
          All
        </Tab>
        <Suspense fallback={null}>
          <Await resolve={collections} errorElement={null}>
            {(data) =>
              data?.collections.nodes
                .filter(
                  (c) =>
                    !HIDDEN_COLLECTION_HANDLES.includes(c.handle) &&
                    c.products.nodes.length > 0,
                )
                .map((c) => (
                  <Tab
                    key={c.id}
                    to={`/collections/${c.handle}`}
                    active={activeHandle === c.handle}
                  >
                    {c.title}
                  </Tab>
                ))
            }
          </Await>
        </Suspense>
      </nav>
    </div>
  );
}

function Tab({
  to,
  active,
  children,
}: {
  to: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      to={to}
      prefetch="intent"
      preventScrollReset
      aria-current={active ? 'page' : undefined}
      className={cn(
        'px-3 py-1.5 rounded-md border text-sm font-medium uppercase tracking-wide transition-colors',
        active
          ? 'bg-black border-black text-mint'
          : 'bg-white border-black text-black hover:bg-neutral-100',
      )}
    >
      {children}
    </Link>
  );
}

// NOTE: https://shopify.dev/docs/api/storefront/latest/queries/collections
export const COLLECTION_TABS_QUERY = `#graphql
  query CollectionTabs($country: CountryCode, $language: LanguageCode)
  @inContext(country: $country, language: $language) {
    collections(first: 50) {
      nodes {
        id
        title
        handle
        # Only to leave out empty collections
        products(first: 1) {
          nodes {
            id
          }
        }
      }
    }
  }
` as const;
