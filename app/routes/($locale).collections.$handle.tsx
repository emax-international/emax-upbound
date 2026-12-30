import {redirect, type LoaderFunctionArgs} from '@shopify/remix-oxygen';
import {useLoaderData, type MetaFunction} from 'react-router';
import {getPaginationVariables, Analytics} from '@shopify/hydrogen';
import {PaginatedResourceSection} from '~/components/PaginatedResourceSection';
import {redirectIfHandleIsLocalized} from '~/lib/redirect';
import {ProductItem} from '~/components/ProductItem';
import {
  COLLECTION_TABS_QUERY,
  CollectionTabs,
} from '~/components/collections/CollectionTabs';
import {EmptyResult} from '~/components/EmptyResult';
import {fetchListedProducts} from '~/lib/productVisibility';
import type {CollectionQuery} from 'types/storefrontapi.generated';

export const meta: MetaFunction<typeof loader> = ({data}) => {
  return [{title: `Upbound | ${data?.collection.title ?? ''} Collection`}];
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
async function loadCriticalData({
  context,
  params,
  request,
}: LoaderFunctionArgs) {
  const {handle} = params;
  const {storefront} = context;
  const paginationVariables = getPaginationVariables(request, {
    pageBy: 8,
  });

  if (!handle) {
    throw redirect('/collections');
  }

  // Hidden / staging products are left out; short pages are topped up from
  // the next batch so "Load more" never leads to an empty page
  const found: {collection?: CollectionQuery['collection']} = {};
  const products = await fetchListedProducts(
    paginationVariables,
    async (variables) => {
      const result = await storefront.query(COLLECTION_QUERY, {
        variables: {handle, ...variables},
      });
      found.collection ??= result.collection;
      return result.collection?.products;
    },
  );

  const {collection} = found;
  if (!collection || !products) {
    throw new Response(`Collection ${handle} not found`, {
      status: 404,
    });
  }

  // The API handle might be localized, so redirect to the localized handle
  redirectIfHandleIsLocalized(request, {handle, data: collection});

  return {
    collection: {
      ...collection,
      products,
    },
  };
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
  const {collectionTabs, collection} = useLoaderData<typeof loader>();

  return (
    <div className="collection page-py page-px">
      <CollectionTabs
        collections={collectionTabs}
        activeHandle={collection.handle}
      />
      {collection?.products?.nodes?.length > 0 ? (
        <PaginatedResourceSection
          connection={collection.products}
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
      <Analytics.CollectionView
        data={{
          collection: {
            id: collection.id,
            handle: collection.handle,
          },
        }}
      />
    </div>
  );
}

const PRODUCT_ITEM_FRAGMENT = `#graphql
  fragment MoneyProductItem on MoneyV2 {
    amount
    currencyCode
  }
  fragment ProductItem on Product {
    id
    tags
    handle
    title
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
        ...MoneyProductItem
      }
      maxVariantPrice {
        ...MoneyProductItem
      }
    }
    compareAtPriceRange {
      minVariantPrice {
        ...MoneyProductItem
      }
      maxVariantPrice {
        ...MoneyProductItem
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

// NOTE: https://shopify.dev/docs/api/storefront/2022-04/objects/collection
const COLLECTION_QUERY = `#graphql
  ${PRODUCT_ITEM_FRAGMENT}
  query Collection(
    $handle: String!
    $country: CountryCode
    $language: LanguageCode
    $first: Int
    $last: Int
    $startCursor: String
    $endCursor: String
  ) @inContext(country: $country, language: $language) {
    collection(handle: $handle) {
      id
      handle
      title
      description
      products(
        first: $first,
        last: $last,
        before: $startCursor,
        after: $endCursor
      ) {
        nodes {
          ...ProductItem
        }
        pageInfo {
          hasPreviousPage
          hasNextPage
          endCursor
          startCursor
        }
      }
    }
  }
` as const;
