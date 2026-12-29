import {data, redirect, type ActionFunctionArgs} from '@shopify/remix-oxygen';
import {createSelectedCheckout} from '~/lib/cartSelectedCheckout';

/**
 * POST /api/cart-checkout with one `lineId` per ticked item (CartMainV2).
 * Redirects to Shopify checkout for those items, or returns {error}.
 */
export async function action({request, context}: ActionFunctionArgs) {
  const form = await request.formData();
  const lineIds = form.getAll('lineId').map(String).filter(Boolean);

  const result = await createSelectedCheckout(context, request, lineIds);
  if (!result.ok) return data({error: result.error}, {status: 400});

  return redirect(result.checkoutUrl, {status: 303});
}

export async function loader() {
  return redirect('/cart');
}
