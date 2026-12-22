import { describe, expect, test, vi } from 'vitest';
import { render } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import uiReducer, { uiSelectors } from 'app/store/slices/ui';
import { DriveItemData } from 'app/drive/types';
import EditItemNameDialog from './EditItemNameDialog';

vi.mock('app/i18n/provider/TranslationProvider', () => ({
  useTranslationContext: () => ({ translate: (key: string) => key }),
}));

// Required: importing storage.thunks directly hits a pre-existing circular import (`storageExtraReducers` accessed
// before initialization in storage/index.ts); the app avoids it because the store loads first.
vi.mock('app/store/slices/storage/storage.thunks', () => ({ default: {} }));

const aFile = { uuid: 'report-uuid', name: 'report', plainName: 'report', isFolder: false } as DriveItemData;

const renderDialog = (isOpen: boolean) => {
  const store = configureStore({ reducer: { ui: uiReducer } });
  const buildDialog = (isDialogOpen: boolean) => (
    <Provider store={store}>
      <EditItemNameDialog item={aFile} isOpen={isDialogOpen} />
    </Provider>
  );
  const rendered = render(buildDialog(isOpen));
  return {
    store,
    rerenderDialog: (isDialogOpen: boolean) => rendered.rerender(buildDialog(isDialogOpen)),
    ...rendered,
  };
};

const isSomeDialogOpen = (store: ReturnType<typeof renderDialog>['store']) =>
  uiSelectors.isSomeDialogOpen(store.getState() as never);

describe('Rename dialog reporting its state to the app', () => {
  test('When the rename dialog opens, then the app reports a dialog is open', () => {
    const { store } = renderDialog(true);

    expect(isSomeDialogOpen(store)).toBe(true);
  });

  test('When the rename dialog is closed, then the app reports no dialog is open', () => {
    const { store } = renderDialog(false);

    expect(isSomeDialogOpen(store)).toBe(false);
  });

  test('When the rename dialog closes after being open, then the app reports no dialog is open', () => {
    const { store, rerenderDialog } = renderDialog(true);

    rerenderDialog(false);

    expect(isSomeDialogOpen(store)).toBe(false);
  });

  test('When the rename dialog unmounts while open, then the app reports no dialog is open', () => {
    const { store, unmount } = renderDialog(true);

    unmount();

    expect(isSomeDialogOpen(store)).toBe(false);
  });
});
