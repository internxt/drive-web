import { DriveItemData } from 'app/drive/types';

export const getGridVisualOrder = (items: DriveItemData[]): DriveItemData[] => [
  ...items.filter((i) => i.isFolder),
  ...items.filter((i) => !i.isFolder),
];
