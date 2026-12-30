import {type LoaderFunctionArgs} from '@shopify/remix-oxygen';
import {useLoaderData, type MetaFunction} from 'react-router';
import {getPaginationVariables} from '@shopify/hydrogen';
import {PaginatedResourceSection} from '~/components/PaginatedResourceSection';
import {ProductItem} from '~/components/ProductItem';
import {
  COLLECTION_TABS_QUERY,
  CollectionTabs,
} from '~/components/collections/CollectionTabs';
import {EmptyResult} from '~/components/EmptyResult';
import { fetchListedProducts } from '~/lib/productVisibility';

export const meta: MetaFunction<typeof loader> = () => {
  return [{title: `Upbound | Products`}];
};
export async function loader(args: LoaderFunctionArgs) {
  // Start fetching non-critical data without blocking time to first byte
  const deferredData = loadDeferredData(args);

  // Await the critical data required to render initial state of the page
  const criticalData = await loadCriticalData(args);

  return {...deferredData, ...criticalData};
}

/**
 * Load data necessary for rendering content above the fold. This is the critical data
 * needed to render the page. If it's unavailable, the whole page should 400 or 500 error.
 */
async function loadCriticalData({context, request}: LoaderFunctionArgs) {
  const {storefront} = context;
  const paginationVariables = getPaginationVariables(request, {
    pageBy: 8,
  });

  // Hidden / staging products are left out; short pages are topped up from
  // the next batch so "Load more" never leads to an empty page
  const products = await fetchListedProducts(
    paginationVariables,
    async (variables) =>
      (await storefront.query(CATALOG_QUERY, {variables})).products,
  );

  if (!products) {
    throw new Response('Products could not be loaded', {status: 500});
  }

  return {products};
}

/**
 * Load data for rendering content below the fold. This data is deferred and will be
 * fetched after the initial page load. If it's unavailable, the page should still 200.
 * Make sure to not throw any errors here, as it will cause the page to 500.
 */
function loadDeferredData({context}: LoaderFunctionArgs) {
  const collectionTabs = context.storefront
    .query(COLLECTION_TABS_QUERY)
    .catch((error) => {
      console.error(error);
      return null;
    });

  return {collectionTabs};
}

export default function Collection() {
  const {collectionTabs, products} = useLoaderData<typeof loader>();

  return (
    <div className="collection page-py page-px">
      <CollectionTabs
        collections={collectionTabs}
        activeHandle="all"
      />
      {products?.nodes?.length > 0 ? (
        <PaginatedResourceSection
          connection={products}
          resourcesClassName="products-grid max-w-content"
        >
          {({node: product, index}) => (
            <ProductItem
              key={product.id}
              product={product}
              loading={index < 8 ? 'eager' : undefined}
            />
          )}
        </PaginatedResourceSection>
      ) : (
        <EmptyResult
          title="No products found"
          description="We couldn't find any products in this collection. Try checking back later or explore our other collections."
          ctaText="Explore collections"
          ctaLink="/collections"
        />
      )}
    </div>
  );
}

const COLLECTION_ITEM_FRAGMENT = `#graphql
  fragment MoneyCollectionItem on MoneyV2 {
    amount
    currencyCode
  }
  fragment CollectionItem on Product {
    id
    handle
    title
    tags
    images(first: 5) {
      nodes {
        id
        altText
        url
        width
        height
      }
    }
    featuredImage {
      id
      altText
      url
      width
      height
    }
    priceRange {
      minVariantPrice {
        ...MoneyCollectionItem
      }
      maxVariantPrice {
        ...MoneyCollectionItem
      }
    }
    compareAtPriceRange {
      minVariantPrice {
        ...MoneyCollectionItem
      }
      maxVariantPrice {
        ...MoneyCollectionItem
      }
    }
    selectedOrFirstAvailableVariant(ignoreUnknownOptions: true) {
      id
      title
      availableForSale
      price {
        amount
        currencyCode
      }
      freeGift: metafield(key: "free_gift", namespace: "custom") {
        value
      }
    }
    productType
  }
` as const;

// NOTE: https://shopify.dev/docs/api/storefront/latest/objects/product
const CATALOG_QUERY = `#graphql
  query Catalog(
    $country: CountryCode
    $language: LanguageCode
    $first: Int
    $last: Int
    $startCursor: String
    $endCursor: String
  ) @inContext(country: $country, language: $language) {
    products(first: $first, last: $last, before: $startCursor, after: $endCursor) {
      nodes {
        ...CollectionItem
      }
      pageInfo {
        hasPreviousPage
        hasNextPage
        startCursor
        endCursor
      }
    }
  }
  ${COLLECTION_ITEM_FRAGMENT}
` as const;
