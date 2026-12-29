// NOTE: https://shopify.dev/docs/api/admin-graphql/latest/queries/discountNodes
// Looks up a specific customer's active discounts (assigned via Shopify's
// native "Specific customers" discount eligibility) so they can be offered
// as pickable options in the cart. No manually-curated/duplicated list —
// this reads real discounts live from Shopify.

// What the cart needs from each kind of code discount: how to show it, and
// its class + "Combinations" settings so the voucher picker can tell which
// codes may be used together (see ~/lib/discountCombine).
const CODE_DISCOUNT_FIELDS = `
  title
  summary
  status
  endsAt
  discountClasses
  combinesWith {
    orderDiscounts
    productDiscounts
    shippingDiscounts
  }
  codes(first: 1) {
    nodes {
      code
    }
  }
`;

// Buy X get Y discounts have no minimum requirement field.
const MINIMUM_FIELDS = `
  minimumRequirement {
    __typename
    ... on DiscountMinimumSubtotal {
      greaterThanOrEqualToSubtotal {
        amount
      }
    }
    ... on DiscountMinimumQuantity {
      greaterThanOrEqualToQuantity
    }
  }
`;

export const CART_DISCOUNTS_QUERY = `#graphql
  query CustomerCartDiscounts($query: String!, $first: Int!) {
    discountNodes(first: $first, query: $query) {
      nodes {
        id
        discount {
          __typename
          ... on DiscountCodeBasic {
            ${CODE_DISCOUNT_FIELDS}
            ${MINIMUM_FIELDS}
            customerSelection {
              ... on DiscountCustomerAll {
                allCustomers
              }
              ... on DiscountCustomers {
                customers {
                  id
                }
              }
            }
          }
          ... on DiscountCodeFreeShipping {
            ${CODE_DISCOUNT_FIELDS}
            ${MINIMUM_FIELDS}
            customerSelection {
              ... on DiscountCustomerAll {
                allCustomers
              }
              ... on DiscountCustomers {
                customers {
                  id
                }
              }
            }
          }
          ... on DiscountCodeBxgy {
            ${CODE_DISCOUNT_FIELDS}
            customerSelection {
              ... on DiscountCustomerAll {
                allCustomers
              }
              ... on DiscountCustomers {
                customers {
                  id
                }
              }
            }
          }
        }
      }
    }
  }
`;

// A code the customer typed in (or one already on the cart that isn't in
// their voucher list), looked up so its combinations can be checked.
export const CODE_DISCOUNT_BY_CODE_QUERY = `#graphql
  query CodeDiscountByCode($code: String!) {
    codeDiscountNodeByCode(code: $code) {
      id
      codeDiscount {
        __typename
        ... on DiscountCodeBasic {
          ${CODE_DISCOUNT_FIELDS}
          ${MINIMUM_FIELDS}
        }
        ... on DiscountCodeFreeShipping {
          ${CODE_DISCOUNT_FIELDS}
          ${MINIMUM_FIELDS}
        }
        ... on DiscountCodeBxgy {
          ${CODE_DISCOUNT_FIELDS}
        }
      }
    }
  }
`;

export type DiscountClass = 'PRODUCT' | 'ORDER' | 'SHIPPING';

export type CartDiscountOption = {
  code: string;
  label: string;
  // Shopify's auto-generated discount summary (e.g. "5% off orders over
  // RM50") — null when it wouldn't say anything the label doesn't already.
  description: string | null;
  // When the discount stops working (ISO date-time), or null if it never
  // expires. Format with formatVoucherExpiry (~/lib/rewards).
  endsAt: string | null;
  // What the discount takes money off. Empty when unknown (e.g. a code
  // already on the cart that couldn't be looked up) — then it's never
  // greyed out, and Shopify decides when it's applied.
  classes: DiscountClass[];
  // The discount's "Combinations" setting in Shopify admin.
  combinesWith: {product: boolean; order: boolean; shipping: boolean};
  // Minimum purchase requirement, if any.
  minSpend: string | null;
  minQuantity: number | null;
};
