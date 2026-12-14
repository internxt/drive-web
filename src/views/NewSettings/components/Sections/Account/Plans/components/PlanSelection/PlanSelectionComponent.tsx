import { DisplayPrice } from '@internxt/sdk/dist/drive/payments/types/types';
import PlanSelectionCard from './PlanSelectionCard';
import { bytesToString } from 'app/drive/services/size.service';
import { displayAmount } from '../../../../../../utils/planUtils';
import { PlanSelectionCardSkeleton } from './skeletons/PlanSelectionCardSkeleton';
import { currencyService } from 'views/Checkout/services';
import { Translate } from 'app/i18n/types';

interface PlanSelectionComponentProps {
  pricesToRender: DisplayPrice[];
  priceSelected: DisplayPrice;
  freePlanData: DisplayPrice;
  showFreePriceCard: boolean;
  isFreePlan: boolean;
  isCurrentSubscriptionPlan: (plan: DisplayPrice) => boolean;
  translate: Translate;
  onPriceSelected: (plan) => void;
}

export const PlanSelectionComponent = ({
  pricesToRender,
  freePlanData,
  priceSelected,
  showFreePriceCard,
  isFreePlan,
  isCurrentSubscriptionPlan,
  translate,
  onPriceSelected,
}: PlanSelectionComponentProps) => {
  const skeletonItems = 3;
  const skeletonKeys = Array.from({ length: skeletonItems }, (_, i) => `plan-skeleton-${i}`);

  const getPriceText = (plan: DisplayPrice) => {
    const amount = displayAmount(plan.amount).replace(/\.00$/, '');
    const currency = currencyService.getCurrencySymbol(plan.currency.toUpperCase());
    const monthlyLabel =
      plan.interval === 'lifetime' ? '' : translate('preferences.account.plans.month')?.toLowerCase();

    return `${amount} ${currency} ${monthlyLabel}`;
  };

  return (
    <div className="flex flex-1 flex-col items-stretch space-y-2.5">
      {pricesToRender.length > 0 ? (
        <>
          {pricesToRender.map((price) => (
            <PlanSelectionCard
              key={price.id}
              onClick={() => onPriceSelected(price)}
              isSelected={priceSelected?.id === price.id}
              planName={price.planName}
              capacity={bytesToString(price.bytes)}
              priceText={getPriceText(price)}
              isCurrentPlan={isCurrentSubscriptionPlan(price)}
            />
          ))}
          {showFreePriceCard && (
            <PlanSelectionCard
              key={freePlanData.id}
              onClick={() => onPriceSelected(freePlanData)}
              isSelected={priceSelected?.id === freePlanData.id}
              planName={freePlanData.planName}
              capacity={bytesToString(freePlanData.bytes)}
              priceText={freePlanData.currency}
              isCurrentPlan={isFreePlan}
            />
          )}
        </>
      ) : (
        skeletonKeys.map((key) => <PlanSelectionCardSkeleton key={key} />)
      )}
    </div>
  );
};
