import { useState } from 'react';
import { useSelector } from 'react-redux';
import { UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { AppView } from 'app/core/types';
import { FreeStoragePlan } from 'app/drive/types';
import { bytesToString } from 'app/drive/services/size.service';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import { RootState } from 'app/store';
import { PlanState, planThunks } from 'app/store/slices/plan';
import errorService from 'services/error.service';
import navigationService from 'services/navigation.service';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { useAppDispatch } from 'app/store/hooks';
import { currencyService } from 'views/Checkout/services';
import { formatPrice } from 'views/Checkout/utils/formatPrice';
import Section from '../../../Section';
import CancelSubscriptionDialog from '../../Workspace/Billing/CancelSubscriptionDialog';
import { AvailablePlan, useAvailablePlans } from '../../../../hooks/useAvailablePlans';
import { useSubscriptionCancellation, useVersionLimitsPolling } from '../../../../hooks';
import { getCurrentUsage, getPlanInfo, getPlanName, getProductPlanAction } from '../../../../utils/planUtils';
import { getNextBillingDate } from '../../../../utils';
import PlanCard from './components/PlanCard';
import ChangeProductPlanDialog from './components/ChangeProductPlanDialog';
import PlanSelectionCard from './components/PlanSelection/PlanSelectionCard';
import { PlanSelectionCardSkeleton } from './components/PlanSelection/skeletons/PlanSelectionCardSkeleton';
import { InfoPlanCardSkeleton } from './components/PlanSelection/skeletons/InfoPlanCardSkeleton';

const FREE_PLAN_ID = 'free';
const PLAN_REFRESH_DELAY_MS = 2000;
const SKELETON_KEYS = ['plan-skeleton-0', 'plan-skeleton-1', 'plan-skeleton-2', 'plan-skeleton-3'];

interface ProductPlansSectionProps {
  onClosePreferences: () => void;
}

const ProductPlansSection = ({ onClosePreferences }: ProductPlansSectionProps) => {
  const { translate } = useTranslationContext();
  const plan = useSelector<RootState, PlanState>((state) => state.plan);
  const catalogPlans = useAvailablePlans();
  const pollVersionLimitsUntilChanged = useVersionLimitsPolling();
  const dispatch = useAppDispatch();

  const [selectedPlanId, setSelectedPlanId] = useState<string>();
  const [isCancelSubscriptionModalOpen, setIsCancelSubscriptionModalOpen] = useState(false);
  const [planToChangeTo, setPlanToChangeTo] = useState<AvailablePlan>();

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

  const { individualSubscription, planLimit } = plan;
  const isFreePlan = individualSubscription?.type === 'free';
  const isLifetimeUser = individualSubscription?.type === 'lifetime';
  const availablePlans = catalogPlans?.filter((catalogPlan) =>
    isLifetimeUser ? catalogPlan.lifetimeAmount !== undefined : catalogPlan.lowestMonthlyAmount !== undefined,
  );
  const isSubscriber = individualSubscription?.type === 'subscription';
  const currentProductId = individualSubscription?.type === 'free' ? undefined : individualSubscription?.productId;
  const currentPlan = availablePlans?.find((availablePlan) => availablePlan.productId === currentProductId);
  const defaultPlanId = currentPlan?.productId ?? (isFreePlan ? FREE_PLAN_ID : availablePlans?.[0]?.productId);
  const activePlanId = selectedPlanId ?? defaultPlanId ?? FREE_PLAN_ID;
  const selectedPlan = availablePlans?.find((availablePlan) => availablePlan.productId === activePlanId);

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

  const goToCheckout = ({ productId, currency }: AvailablePlan) => {
    onClosePreferences();
    navigationService.push(AppView.Checkout, { productId, currency });
  };

  const choosePlan = (availablePlan: AvailablePlan) => {
    if (isSubscriber) {
      setPlanToChangeTo(availablePlan);
      return;
    }
    goToCheckout(availablePlan);
  };

  const onPlanChanged = () => {
    setPlanToChangeTo(undefined);
    notificationsService.show({
      text: translate('preferences.account.plans.changePlanDialog.success'),
      type: ToastType.Success,
    });
    setTimeout(() => {
      void dispatch(planThunks.initializeThunk());
    }, PLAN_REFRESH_DELAY_MS);
    pollVersionLimitsUntilChanged().catch((error) => errorService.reportError(errorService.castError(error)));
  };

  const goToLifetimeCheckout = (productId: string, lifetimePriceId: string) => {
    onClosePreferences();
    navigationService.push(AppView.Checkout, {
      productId,
      planId: lifetimePriceId,
      currency: isSubscriber ? individualSubscription.currency : undefined,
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
        onClick={() => choosePlan(selectedPlan)}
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
                    onClick={() => setSelectedPlanId(availablePlan.productId)}
                    isSelected={activePlanId === availablePlan.productId}
                    planName={availablePlan.planName}
                    capacity={bytesToString(availablePlan.bytes)}
                    priceText={getPriceText(availablePlan)}
                    isCurrentPlan={availablePlan.productId === currentProductId}
                  />
                ))}
                <PlanSelectionCard
                  onClick={() => setSelectedPlanId(FREE_PLAN_ID)}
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

      {planToChangeTo && isSubscriber && (
        <ChangeProductPlanDialog
          plan={planToChangeTo}
          subscription={individualSubscription}
          onClose={() => setPlanToChangeTo(undefined)}
          onPlanChanged={onPlanChanged}
          onLifetimeChosen={(lifetimePriceId) => goToLifetimeCheckout(planToChangeTo.productId, lifetimePriceId)}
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
