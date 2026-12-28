import {ChevronRight, TicketPercent} from 'lucide-react';
import type {CartApiQueryFragment} from 'types/storefrontapi.generated';

/**
 * The cart's "Voucher / Discount" row: shows the applied codes (or "Select
 * and enter code") and opens the voucher panel (VoucherPanelV2). Used by
 * both the original and the new cart.
 */
export function VoucherDiscountRow({
  discountCodes,
  onOpen,
}: {
  discountCodes?: CartApiQueryFragment['discountCodes'];
  onOpen: () => void;
}) {
  const appliedCodes =
    discountCodes?.filter((d) => d.applicable).map((d) => d.code) ?? [];

  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full flex items-center gap-3 py-3 border-y border-neutral-300 text-left"
    >
      <span className="size-7 rounded-full bg-black text-white flex items-center justify-center shrink-0">
        <TicketPercent className="size-4" />
      </span>
      <span className="font-medium">Voucher / Discount</span>
      <span className="ml-auto text-sm text-mid-grey truncate max-w-[45%]">
        {appliedCodes.length > 0 ? appliedCodes.join(', ') : 'Select and enter code'}
      </span>
      <ChevronRight className="size-4 shrink-0" />
    </button>
  );
}
