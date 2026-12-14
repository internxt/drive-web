import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { UserSubscription, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { planThunks } from 'app/store/slices/plan';
import { paymentService } from 'views/Checkout/services';
import { useSubscriptionChangePolling } from './useSubscriptionChangePolling';

const { mockDispatch, mockState } = vi.hoisted(() => ({
  mockDispatch: vi.fn(),
  mockState: { individualSubscription: null as UserSubscription | null },
}));

vi.mock('app/store/hooks', () => ({
  useAppDispatch: () => mockDispatch,
}));

vi.mock('react-redux', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-redux')>()),
  useSelector: (selector: (state: unknown) => unknown) => selector({ plan: mockState }),
}));

const subscription = (priceId: string) =>
  ({ type: 'subscription', productId: 'prod_essential', priceId, currency: 'usd' }) as UserSubscription;

const pollUntilDone = async (poll: Promise<void>) => {
  await act(async () => {
    await vi.runAllTimersAsync();
    await poll;
  });
};

describe('Refreshing the plan after the subscription changes', () => {
  const initializeAction = { type: 'plan/initialize' };

  beforeEach(() => {
    vi.useFakeTimers();
    mockState.individualSubscription = subscription('price_year_1');
    vi.spyOn(planThunks, 'initializeThunk').mockReturnValue(initializeAction as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    mockDispatch.mockReset();
  });

  test('When the subscription already shows the new price, then the plan is refreshed after the first check', async () => {
    const getUserSubscription = vi
      .spyOn(paymentService, 'getUserSubscription')
      .mockResolvedValue(subscription('price_year_3'));
    const { result } = renderHook(() => useSubscriptionChangePolling());

    await pollUntilDone(result.current());

    expect(getUserSubscription).toHaveBeenCalledTimes(1);
    expect(getUserSubscription).toHaveBeenCalledWith(UserType.Individual);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(initializeAction);
  });

  test('When the new price shows up on a later check, then the plan is refreshed only after that check', async () => {
    const getUserSubscription = vi
      .spyOn(paymentService, 'getUserSubscription')
      .mockResolvedValueOnce(subscription('price_year_1'))
      .mockResolvedValue(subscription('price_year_3'));
    const { result } = renderHook(() => useSubscriptionChangePolling());

    await pollUntilDone(result.current());

    expect(getUserSubscription).toHaveBeenCalledTimes(2);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(initializeAction);
  });

  test('When the subscription never changes, then it stops after three checks and refreshes the plan anyway', async () => {
    const getUserSubscription = vi
      .spyOn(paymentService, 'getUserSubscription')
      .mockResolvedValue(subscription('price_year_1'));
    const { result } = renderHook(() => useSubscriptionChangePolling());

    await pollUntilDone(result.current());

    expect(getUserSubscription).toHaveBeenCalledTimes(3);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(initializeAction);
  });

  test('When checking the subscription fails, then the plan is still refreshed and the error is passed on', async () => {
    vi.spyOn(paymentService, 'getUserSubscription').mockRejectedValue(new Error('Network error'));
    const { result } = renderHook(() => useSubscriptionChangePolling());

    const poll = result.current();
    const outcome = expect(poll).rejects.toThrow('Network error');
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    await outcome;
    expect(mockDispatch).toHaveBeenCalledWith(initializeAction);
  });
});
