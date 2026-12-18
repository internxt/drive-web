import { describe, expect, test } from 'vitest';
import { DriveItemData } from 'app/drive/types';
import { getGridVisualOrder } from './gridVisualOrder';

const createItem = (uuid: string, isFolder: boolean): DriveItemData => ({ uuid, isFolder }) as unknown as DriveItemData;

describe('getGridVisualOrder', () => {
  test('When files and folders are mixed, then folders come first and the relative order is kept', () => {
    const file1 = createItem('f1', false);
    const folder1 = createItem('d1', true);
    const file2 = createItem('f2', false);
    const folder2 = createItem('d2', true);

    expect(getGridVisualOrder([file1, folder1, file2, folder2])).toEqual([folder1, folder2, file1, file2]);
  });

  test('When there are no items, then the result is empty', () => {
    expect(getGridVisualOrder([])).toEqual([]);
  });
});
