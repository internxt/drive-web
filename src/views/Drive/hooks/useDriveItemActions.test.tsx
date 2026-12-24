import { renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import navigationService from 'services/navigation.service';
import useDriveItemActions from './useDriveItemActions';

vi.mock('services/navigation.service', () => ({
  default: { pushFolder: vi.fn(), pushFile: vi.fn(), isCurrentPath: vi.fn(() => false) },
}));

vi.mock('app/store/hooks', () => ({
  useAppDispatch: () => vi.fn(),
  useAppSelector: () => undefined,
}));

const { handleItemClick, selectSingle } = vi.hoisted(() => ({ handleItemClick: vi.fn(), selectSingle: vi.fn() }));

vi.mock('./useShiftSelection', () => ({
  default: () => ({ handleItemClick, selectSingle }),
}));

const file = { uuid: 'file-uuid', isFolder: false };

const createEvent = (modifiers: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean }) => ({
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  ...modifiers,
  stopPropagation: vi.fn(),
});

describe('onNameClicked', () => {
  test('When the name is clicked without modifiers, then the item opens and the event stops propagating', () => {
    const { result } = renderHook(() => useDriveItemActions(file));
    const event = createEvent({});

    result.current.onNameClicked(event);

    expect(navigationService.pushFile).toHaveBeenCalledWith('file-uuid', undefined);
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  test.each([{ shiftKey: true }, { metaKey: true }, { ctrlKey: true }])(
    'When the name is clicked with a modifier key, then the item does not open and the event keeps propagating',
    (modifiers) => {
      const { result } = renderHook(() => useDriveItemActions(file));
      const event = createEvent(modifiers);

      result.current.onNameClicked(event);

      expect(navigationService.pushFile).not.toHaveBeenCalled();
      expect(event.stopPropagation).not.toHaveBeenCalled();
    },
  );
});

describe('onItemClicked', () => {
  test('When the item is clicked with an event, then the click is delegated to shift selection', () => {
    const { result } = renderHook(() => useDriveItemActions(file));
    const event = createEvent({}) as unknown as React.MouseEvent;

    result.current.onItemClicked(event);

    expect(handleItemClick).toHaveBeenCalledWith(file, event);
    expect(selectSingle).not.toHaveBeenCalled();
  });

  test('When the item is clicked without an event, then only that item is selected', () => {
    const { result } = renderHook(() => useDriveItemActions(file));

    result.current.onItemClicked();

    expect(selectSingle).toHaveBeenCalledWith(file);
    expect(handleItemClick).not.toHaveBeenCalled();
  });
});
