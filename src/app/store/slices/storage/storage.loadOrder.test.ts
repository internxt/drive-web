import { describe, expect, test } from 'vitest';

describe('Loading the storage state', () => {
  test('When the storage actions are loaded before the storage state, then the state still reacts to them', async () => {
    const { default: storageThunks } = await import('./storage.thunks');
    const { default: storageReducer } = await import('.');

    const initialState = storageReducer(undefined, { type: 'app/start' });
    const loadingTrashState = storageReducer(initialState, storageThunks.fetchDeletedThunk.pending('request-id'));

    expect(initialState.isLoadingRecents).toBe(false);
    expect(loadingTrashState.isLoadingRecents).toBe(true);
  });
});
