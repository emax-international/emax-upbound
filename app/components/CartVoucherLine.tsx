import {Image, type OptimisticCartLine} from '@shopify/hydrogen';
import type {CartApiQueryFragment} from 'types/storefrontapi.generated';

/**
 * The RM0 voucher the server adds to a qualifying cart (see syncVoucherLine
 * in ~/lib/cartVoucher.ts). No quantity or remove controls: it comes and goes
 * with the cart total.
 */
export function CartVoucherLine({
  line,
}: {
  line: OptimisticCartLine<CartApiQueryFragment>;
}) {
  const {merchandise} = line;

  return (
    <li className="flex items-center gap-3 py-3 px-3 border-b border-neutral-400 bg-gray-50">
      <div className="shrink-0 w-12 h-12 bg-gray-100 flex items-center justify-center overflow-hidden">
        {merchandise.image ? (
          <Image
            data={merchandise.image}
            alt={merchandise.product.title}
            width={48}
            height={48}
            className="object-cover w-full h-full"
          />
        ) : (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className="w-5 h-5 text-gray-400"
            aria-hidden
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 010 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 010-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375z"
            />
          </svg>
        )}
      </div>
      <div className="flex-1">
        <p className="text-sm font-medium">{merchandise.product.title}</p>
        <p className="text-xs text-gray-400">Emailed to you after your order is delivered</p>
      </div>
      <span className="text-xs bg-mint px-2 py-1 font-bold uppercase tracking-wide rounded-full shrink-0">
        Voucher
      </span>
    </li>
  );
}
