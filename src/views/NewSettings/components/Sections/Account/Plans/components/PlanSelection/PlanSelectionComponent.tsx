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
  const TOTAL_SKELETON_ITEMS = {
    INDIVIDUAL: 5,
    BUSINESS: 2,
  };

  const skeletonItems = TOTAL_SKELETON_ITEMS.INDIVIDUAL;

  const skeletonKeys = Array.from({ length: skeletonItems }, (_, i) => `plan-skeleton-${i}`);

  return (
    <div className="flex flex-1 flex-col items-stretch space-y-2.5">
      {pricesToRender.length > 0 ? (
        <>
          {pricesToRender.map((plan) => (
            <PlanSelectionCard
              key={plan.id}
              onClick={() => onPriceSelected(plan)}
              isSelected={priceSelected?.id === plan.id}
              planName={plan.planName}
              capacity={bytesToString(plan.bytes)}
              currency={currencyService.getCurrencySymbol(plan.currency.toUpperCase())}
              amount={displayAmount(plan.amount).replace(/\.00$/, '')}
              billing={plan.interval === 'lifetime' ? '' : translate('preferences.account.plans.month')?.toLowerCase()}
              isCurrentPlan={isCurrentSubscriptionPlan(plan)}
            />
          ))}
          {showFreePriceCard && (
            <PlanSelectionCard
              key={freePlanData.id}
              onClick={() => onPriceSelected(freePlanData)}
              isSelected={priceSelected?.id === freePlanData.id}
              planName={freePlanData.planName}
              capacity={bytesToString(freePlanData.bytes)}
              currency={freePlanData.currency}
              amount={''}
              billing={''}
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
