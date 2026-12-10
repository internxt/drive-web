import { GiftIcon } from '@phosphor-icons/react';

interface ChristmasGiftBadgeProps {
  label: string;
  className?: string;
}

export const ChristmasGiftBadge = ({ label, className = '' }: ChristmasGiftBadgeProps): JSX.Element => (
  <div
    className={`flex w-fit flex-row items-center gap-2 rounded-full bg-crimson-30 px-3 py-1.5
      shadow-[0_6px_16px] shadow-crimson-30/35 ${className}`}
  >
    <GiftIcon size={16} weight="fill" className="shrink-0 text-white" />
    <p className="text-sm font-semibold text-white">{label}</p>
  </div>
);
