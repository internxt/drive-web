import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { StoragePlan, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { TranslationProvider } from 'app/i18n/provider/TranslationProvider';
import enJson from 'app/i18n/locales/en.json';
import CancelSubscriptionDialog from './CancelSubscriptionDialog';

const CANCELLATION_DATE = '2027-12-15T00:00:00.000Z';

const individualPlan = (commitment: Partial<StoragePlan['commitment']>): StoragePlan =>
  ({
    commitment: { enabled: false, ...commitment },
    cancellationTrial: { redeemed: false },
    tax: { enabled: false },
  }) as StoragePlan;

const modalText = (key: string, values?: Record<string, string>) =>
  i18next.t(`views.account.tabs.billing.cancelSubscriptionModal.${key}`, values);

const renderDialog = (plan: StoragePlan | null) => {
  void i18next.init({ lng: 'en', resources: { en: { translation: enJson } }, initAsync: false });
  const cancelSubscription = vi.fn();

  const dialog = (currentPlan: StoragePlan | null) => (
    <I18nextProvider i18n={i18next}>
      <TranslationProvider>
        <CancelSubscriptionDialog
          individualPlan={currentPlan}
          isOpen
          onClose={vi.fn()}
          currentPlanName="2TB"
          currentPlanInfo="249.99€/2 years"
          currentUsage={0}
          isCancellingSubscription={false}
          userType={UserType.Individual}
          cancelSubscription={cancelSubscription}
        />
      </TranslationProvider>
    </I18nextProvider>
  );
  const { rerender } = render(dialog(plan));

  return { cancelSubscription, rerender: (newPlan: StoragePlan | null) => rerender(dialog(newPlan)) };
};

describe('Cancelling a subscription', () => {
  test('When the subscription has no commitment, then the user is told it ends now and the plan reverts to free', async () => {
    const { cancelSubscription } = renderDialog(individualPlan({ enabled: false }));

    expect(await screen.findByText(modalText('directCancellationDescription'))).toBeInTheDocument();
    expect(screen.getByText(/cancelled immediately/)).toBeInTheDocument();
    expect(screen.queryByText(/runs until/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: modalText('cancelSubscription') }));

    expect(cancelSubscription).toHaveBeenCalledWith(UserType.Individual);
  });

  test('When the subscription is in an annual commitment past its first month, then the user is told until when it runs', async () => {
    renderDialog(
      individualPlan({
        enabled: true,
        isElegibleForCancellation: false,
        cancellationDate: CANCELLATION_DATE,
        remainingMonths: 6,
      }),
    );

    expect(await screen.findByText(/runs until 15 Dec 2027/)).toBeInTheDocument();
    expect(screen.queryByText(modalText('directCancellationDescription'))).not.toBeInTheDocument();
  });

  test('When the plan loads after the dialog and it is in an annual commitment, then the user can only cancel once it is known', async () => {
    const { rerender } = renderDialog(null);

    expect(screen.queryByRole('button', { name: modalText('cancelSubscription') })).not.toBeInTheDocument();
    expect(screen.queryByText(modalText('directCancellationDescription'))).not.toBeInTheDocument();

    rerender(
      individualPlan({
        enabled: true,
        isElegibleForCancellation: false,
        cancellationDate: CANCELLATION_DATE,
        remainingMonths: 6,
      }),
    );

    expect(await screen.findByText(/runs until 15 Dec 2027/)).toBeInTheDocument();
  });
});
