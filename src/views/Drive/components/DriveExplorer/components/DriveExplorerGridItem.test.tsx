import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getDriveItemData } from 'testUtils/fixtures/drive.fixtures';
import DriveExplorerGridItem from './DriveExplorerGridItem';

const mockActions = vi.hoisted(() => ({ onItemClicked: vi.fn() }));
const mockSelection = vi.hoisted(() => ({ isSelected: true }));

vi.mock('views/Drive/hooks', () => ({
  useDriveItemStoreProps: () => ({ isItemSelected: () => mockSelection.isSelected, isEditingName: () => false }),
  useDriveItemActions: () => ({
    onNameClicked: vi.fn(),
    onItemClicked: mockActions.onItemClicked,
    onItemDoubleClicked: vi.fn(),
    downloadAndSetThumbnail: vi.fn(),
  }),
  useDriveItemDrag: () => ({ connectDragSource: (element: JSX.Element) => element, isDraggingThisItem: false }),
  useDriveItemDrop: () => ({ connectDropTarget: (element: JSX.Element) => element, isDraggingOverThisItem: false }),
}));

vi.mock('../../DriveItemDropdownActions', () => ({
  default: () => <div>dropdown-actions</div>,
}));

vi.mock('hooks', () => ({ HOTKEYS: { moveToTrash: 'delete', rename: 'f2' }, useAppHotkey: vi.fn() }));

vi.mock('views/Trash/services', () => ({ moveItemsToTrash: vi.fn() }));

describe('Grid item menu button', () => {
  afterEach(cleanup);

  test('When the menu button of a selected item is clicked, then the item click handler is not called and the menu opens', () => {
    mockSelection.isSelected = true;
    render(<DriveExplorerGridItem item={getDriveItemData({})} />);

    fireEvent.click(document.getElementById('dropdown-basic') as HTMLElement);

    expect(mockActions.onItemClicked).not.toHaveBeenCalled();
    expect(screen.getByText('dropdown-actions')).toBeInTheDocument();
  });

  test('When the menu button of an unselected item is clicked, then the item click handler is called and the menu opens', () => {
    mockSelection.isSelected = false;
    render(<DriveExplorerGridItem item={getDriveItemData({})} />);

    fireEvent.click(document.getElementById('dropdown-basic') as HTMLElement);

    expect(mockActions.onItemClicked).toHaveBeenCalledTimes(1);
    expect(screen.getByText('dropdown-actions')).toBeInTheDocument();
  });
});
