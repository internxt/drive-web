import { useState } from 'react';
import { useSelector } from 'react-redux';
import { UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { FreeStoragePlan } from 'app/drive/types';
import { bytesToString } from 'app/drive/services/size.service';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import { RootState } from 'app/store';
import { PlanState } from 'app/store/slices/plan';
import { currencyService } from 'views/Checkout/services';
import { formatPrice } from 'views/Checkout/utils/formatPrice';
import Section from '../../../Section';
import CancelSubscriptionDialog from '../../Workspace/Billing/CancelSubscriptionDialog';
import { AvailablePlan, useAvailablePlans } from '../../../../hooks/useAvailablePlans';
import {
  FREE_PLAN_ID,
  usePlanChange,
  usePlanSelection,
  useSubscriptionCancellation,
  useVersionLimitsPolling,
} from '../../../../hooks';
import {
  getCurrentUsage,
  getPlanInfo,
  getPlanName,
  getProductPlanAction,
  isHigherProduct,
} from '../../../../utils/planUtils';
import { getNextBillingDate } from '../../../../utils';
import PlanCard from './components/PlanCard';
import ChangeProductPlanDialog from './components/ChangeProductPlanDialog';
import PlanSelectionCard from './components/PlanSelection/PlanSelectionCard';
import { PlanSelectionCardSkeleton } from './components/PlanSelection/skeletons/PlanSelectionCardSkeleton';
import { InfoPlanCardSkeleton } from './components/PlanSelection/skeletons/InfoPlanCardSkeleton';

const SKELETON_KEYS = ['plan-skeleton-0', 'plan-skeleton-1', 'plan-skeleton-2', 'plan-skeleton-3'];

interface ProductPlansSectionProps {
  onClosePreferences: () => void;
}

const ProductPlansSection = ({ onClosePreferences }: ProductPlansSectionProps) => {
  const { translate } = useTranslationContext();
  const plan = useSelector<RootState, PlanState>((state) => state.plan);
  const catalogPlans = useAvailablePlans();
  const pollVersionLimitsUntilChanged = useVersionLimitsPolling();
  const { individualSubscription, planLimit } = plan;
  const isFreePlan = individualSubscription?.type === 'free';
  const isLifetimeUser = individualSubscription?.type === 'lifetime';
  const availablePlans = catalogPlans?.filter((catalogPlan) =>
    isLifetimeUser ? catalogPlan.lifetimeAmount !== undefined : catalogPlan.lowestMonthlyAmount !== undefined,
  );

  const [isCancelSubscriptionModalOpen, setIsCancelSubscriptionModalOpen] = useState(false);
  const { activePlanId, selectedPlan, currentPlan, currentProductId, selectPlan } = usePlanSelection(
    availablePlans,
    individualSubscription,
  );
  const planChange = usePlanChange({
    subscription: individualSubscription,
    onClosePreferences,
    onCancelSubscription: () => setIsCancelSubscriptionModalOpen(true),
  });

  const {
    isCancellingSubscription,
    isApplyingTrial,
    cancelSubscription,
    activateTrial,
    earlyCancellationClientSecret,
    earlyCancelSubscription,
    onEarlyCancellationConfirmed,
  } = useSubscriptionCancellation({
    onModalClose: () => setIsCancelSubscriptionModalOpen(false),
    onCancelSuccess: () => pollVersionLimitsUntilChanged(),
  });

  const freePlanCapacity = bytesToString(FreeStoragePlan.storageLimit);
  const freePlanText = translate('preferences.account.plans.freeForever');

  const getPriceText = ({ lowestMonthlyAmount, lifetimeAmount, currency }: AvailablePlan) => {
    const currencySymbol = currencyService.getCurrencySymbol(currency);

    if (isLifetimeUser) {
      if (lifetimeAmount === undefined) return '';
      return translate('preferences.account.plans.oneTimePayment', {
        price: `${currencySymbol}${formatPrice(lifetimeAmount)}`,
      });
    }

    if (lowestMonthlyAmount === undefined) return '';
    return translate('preferences.account.plans.fromPerMonth', {
      price: `${currencySymbol}${formatPrice(lowestMonthlyAmount)}`,
    });
  };

  const renderSelectedPlanCard = () => {
    if (!selectedPlan) {
      return (
        <PlanCard
          onClick={() => setIsCancelSubscriptionModalOpen(true)}
          isCurrentPlan={isFreePlan}
          planName={FREE_PLAN_ID}
          capacity={freePlanCapacity}
          currency={freePlanText}
          price={''}
          changePlanType={individualSubscription?.type === 'subscription' ? 'downgrade' : 'free'}
          isLoading={false}
          disableActionButton={false}
        />
      );
    }

    return (
      <PlanCard
        onClick={() => planChange.choosePlan(selectedPlan)}
        isCurrentPlan={selectedPlan.productId === currentProductId}
        planName={selectedPlan.planName}
        capacity={bytesToString(selectedPlan.bytes)}
        currency={''}
        price={getPriceText(selectedPlan)}
        changePlanType={getProductPlanAction({
          currentSubscription: individualSubscription,
          currentPlanBytes: planLimit,
          productId: selectedPlan.productId,
          productBytes: selectedPlan.bytes,
        })}
        isLoading={false}
        disableActionButton={false}
      />
    );
  };

  return (
    <Section title="Plans" onClosePreferences={onClosePreferences}>
      {catalogPlans?.length === 0 ? (
        <p className="text-base text-gray-60">{translate('preferences.account.plans.loadError')}</p>
      ) : (
        <div className="flex flex-row space-x-6">
          <div className="flex flex-1 flex-col items-stretch space-y-2.5">
            {availablePlans ? (
              <>
                {availablePlans.map((availablePlan) => (
                  <PlanSelectionCard
                    key={availablePlan.productId}
                    onClick={() => selectPlan(availablePlan.productId)}
                    isSelected={activePlanId === availablePlan.productId}
                    planName={availablePlan.planName}
                    capacity={bytesToString(availablePlan.bytes)}
                    priceText={getPriceText(availablePlan)}
                    isCurrentPlan={availablePlan.productId === currentProductId}
                  />
                ))}
                <PlanSelectionCard
                  onClick={() => selectPlan(FREE_PLAN_ID)}
                  isSelected={activePlanId === FREE_PLAN_ID}
                  planName={FREE_PLAN_ID}
                  capacity={freePlanCapacity}
                  priceText={freePlanText}
                  isCurrentPlan={isFreePlan}
                />
              </>
            ) : (
              SKELETON_KEYS.map((key) => <PlanSelectionCardSkeleton key={key} />)
            )}
          </div>

          {availablePlans ? renderSelectedPlanCard() : <InfoPlanCardSkeleton />}
        </div>
      )}

      {planChange.planToChangeTo && planChange.paidSubscription && (
        <ChangeProductPlanDialog
          plan={planChange.planToChangeTo}
          subscription={planChange.paidSubscription}
          isHigherPlan={isHigherProduct(planChange.planToChangeTo, currentPlan, planLimit)}
          onClose={planChange.closePlanChange}
          onPlanChanged={planChange.onPlanChanged}
          onCheckoutChosen={planChange.buyInCheckout}
          onCancelSubscription={planChange.cancelSubscriptionInstead}
        />
      )}

      <CancelSubscriptionDialog
        isOpen={isCancelSubscriptionModalOpen}
        individualPlan={plan.individualPlan}
        onClose={() => setIsCancelSubscriptionModalOpen(false)}
        isCancellingSubscription={isCancellingSubscription}
        isApplyingTrial={isApplyingTrial}
        nextBillingDate={getNextBillingDate(individualSubscription)}
        cancelSubscription={() => cancelSubscription(UserType.Individual)}
        activateTrial={activateTrial}
        currentPlanName={getPlanName(plan.individualPlan, plan.planLimit)}
        currentPlanInfo={getPlanInfo(plan.individualPlan)}
        currentUsage={getCurrentUsage(plan.usageDetails)}
        userType={UserType.Individual}
        earlyCancellationClientSecret={earlyCancellationClientSecret}
        earlyCancelSubscription={earlyCancelSubscription}
        onEarlyCancellationConfirmed={onEarlyCancellationConfirmed}
      />
    </Section>
  );
};

export default ProductPlansSection;
