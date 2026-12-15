import { StoragePlan, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import CancelPlanModal from './components/cancelSubscription/paidPlanCancellation/CancelPlanModal';
import { useEffect, useState } from 'react';
import CancelRenewalModal from './components/cancelSubscription/paidPlanCancellation/CancelRenewalModal';
import EndPlanNowModal from './components/cancelSubscription/paidPlanCancellation/EndPlanNowModal';
import { CancellationIncentive } from './components/cancelSubscription/CancellationIncentive';
import { dateService } from 'services';
import SimpleCancelSubscriptionModal from './components/cancelSubscription/SimpleCancelSubscriptionModal';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';

type View = 'simpleCancelSub' | 'cancelPlan' | 'cancelRenewal' | 'endPlanNow' | 'cancellationIncentive';

interface CancelSubscriptionModalProps {
  individualPlan: StoragePlan | null;
  isOpen: boolean;
  onClose: () => void;
  currentPlanName: string;
  currentPlanInfo: string;
  currentUsage: number;
  isCancellingSubscription: boolean;
  isApplyingTrial?: boolean;
  nextBillingDate?: string;
  userType: UserType;
  cancelSubscription: (userType?: UserType) => void;
  activateTrial?: () => void;
  earlyCancellationClientSecret?: string | null;
  earlyCancelSubscription?: () => void;
  onEarlyCancellationConfirmed?: () => void;
}

const CancelSubscriptionDialog = ({
  individualPlan,
  isOpen,
  currentPlanName,
  currentPlanInfo,
  currentUsage,
  isCancellingSubscription,
  isApplyingTrial = false,
  nextBillingDate,
  userType = UserType.Individual,
  activateTrial = () => undefined,
  cancelSubscription,
  earlyCancellationClientSecret,
  earlyCancelSubscription,
  onEarlyCancellationConfirmed,
  onClose,
}: CancelSubscriptionModalProps): JSX.Element => {
  const { translate } = useTranslationContext();

  const isBusiness = userType === UserType.Business;
  const isTaxEnabled = individualPlan?.tax.enabled;
  const commitment = individualPlan?.commitment;
  const cancellationTrial = individualPlan?.cancellationTrial;
  const isCommitmentEnabled = commitment?.enabled;
  const isCancellationTrialRedeemed = cancellationTrial?.redeemed;
  const isElegibleForCancellation = commitment?.isElegibleForCancellation;
  const commitmentRenewal =
    commitment?.cancellationDate && dateService.format(commitment?.cancellationDate, 'DD MMM YYYY');
  const shouldDisplayCancellationIncentiveDialog =
    isCommitmentEnabled && isElegibleForCancellation && !isCancellationTrialRedeemed;

  const getSimpleCancellationDescription = () => {
    if (isBusiness) {
      return translate('views.account.tabs.billing.cancelSubscriptionModal.description.business');
    }
    if (isCommitmentEnabled && isElegibleForCancellation) {
      return translate('views.account.tabs.billing.cancelSubscriptionModal.commitment.firstMonthDescription');
    }
    return translate('views.account.tabs.billing.cancelSubscriptionModal.directCancellationDescription');
  };

  const cancelLegacySubscriptionDescription = getSimpleCancellationDescription();

  const getFirstView = (): View => {
    if (shouldDisplayCancellationIncentiveDialog) return 'cancellationIncentive';
    if (isBusiness || !isCommitmentEnabled || isElegibleForCancellation) return 'simpleCancelSub';
    return 'cancelPlan';
  };

  const firstView = getFirstView();
  const [view, setView] = useState<View>(firstView);

  useEffect(() => {
    setView(firstView);
  }, [firstView]);

  const isPlanKnown = isBusiness || !!individualPlan;
  const isModalOpen = (currentView: View) => isOpen && isPlanKnown && view === currentView;

  const onOpenCancelRenewalDialog = () => {
    setView('cancelRenewal');
  };

  const onCloseCancelRenewalDialog = () => {
    setView('cancelPlan');
  };

  const onOpenEndPlanNowDialog = () => {
    setView('endPlanNow');
  };

  const onCloseEndPlanNowDialog = () => {
    setView('cancelPlan');
  };

  const onConfirmCancelSubscription = () => cancelSubscription(userType);

  return (
    <>
      <SimpleCancelSubscriptionModal
        isOpen={isModalOpen('simpleCancelSub')}
        isCancellingSubscription={isCancellingSubscription}
        description={cancelLegacySubscriptionDescription}
        cancelSubscription={onConfirmCancelSubscription}
        onClose={onClose}
        showStorageInfo={!isBusiness}
        currentUsage={currentUsage}
        currentPlanName={currentPlanName}
        currentPlanInfo={currentPlanInfo}
      />
      <CancellationIncentive
        isOpen={isModalOpen('cancellationIncentive')}
        isApplyingTrial={isApplyingTrial}
        isCancellingSubscription={isCancellingSubscription}
        nextBillingDate={nextBillingDate}
        onClose={onClose}
        cancelSubscription={onConfirmCancelSubscription}
        activateTrial={activateTrial}
      />
      <CancelPlanModal
        isCancelPlanModalDialogOpen={isModalOpen('cancelPlan')}
        currentPlanName={currentPlanName}
        isCancellingSubscription={isCancellingSubscription}
        currentPlanInfo={currentPlanInfo}
        individualPlan={individualPlan}
        isTaxEnabled={isTaxEnabled}
        onClose={onClose}
        onOpenCancelRenewalDialog={onOpenCancelRenewalDialog}
        onOpenEndPlanNowDialog={earlyCancelSubscription ? onOpenEndPlanNowDialog : undefined}
      />
      <CancelRenewalModal
        isCancelRenewalOpen={isModalOpen('cancelRenewal')}
        isCancellingSubscription={isCancellingSubscription}
        commitmentRenewal={commitmentRenewal}
        onGoBack={onCloseCancelRenewalDialog}
        cancelSubscription={onConfirmCancelSubscription}
      />
      {earlyCancelSubscription && onEarlyCancellationConfirmed && (
        <EndPlanNowModal
          isOpen={isModalOpen('endPlanNow')}
          currentPlanName={currentPlanName}
          currentPlanInfo={currentPlanInfo}
          currentUsage={currentUsage}
          amountToPay={commitment?.earlyCancellationFee}
          isTaxEnabled={isTaxEnabled}
          isCancellingSubscription={isCancellingSubscription}
          earlyCancellationClientSecret={earlyCancellationClientSecret ?? null}
          onEarlyCancel={earlyCancelSubscription}
          onEarlyCancellationConfirmed={onEarlyCancellationConfirmed}
          onGoBack={onCloseEndPlanNowDialog}
        />
      )}
    </>
  );
};

export default CancelSubscriptionDialog;
