/**
 * Spend-and-get voucher campaigns (`cart_voucher_campaign` metaobject),
 * shown as a progress card in the cart, plus an RM0 voucher line once the
 * cart qualifies. Shopify Flow issues the actual voucher code. See
 * ~/lib/cartVoucher.ts for how one is picked.
 */
export const CART_VOUCHER_CAMPAIGNS_CMS_QUERY = `#graphql
  query CartVoucherCampaignsCms {
    cartVoucherCampaigns: metaobjects(type: "cart_voucher_campaign", first: 20) {
      nodes {
        id
        handle
        title: field(key: "title") { value }
        active: field(key: "active") { value }
        minSpend: field(key: "minimum_spend") { value }
        voucherValue: field(key: "voucher_value") { value }
        startDate: field(key: "start_date") { value }
        endDate: field(key: "end_date") { value }
        progressMessage: field(key: "progress_message") { value }
        unlockedMessage: field(key: "unlocked_message") { value }
        note: field(key: "note") { value }
        # RM0 voucher product added to the cart once the cart qualifies
        voucherProduct: field(key: "voucher_product") {
          reference {
            ... on ProductVariant { id }
          }
        }
      }
    }
  }
` as const;
