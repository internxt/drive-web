import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { DriveItemData } from 'app/drive/types';
import { useAppSelector } from 'app/store/hooks';
import storageSelectors from 'app/store/slices/storage/storage.selectors';

export interface ShiftSelectionContextValue {
  anchorRef: React.MutableRefObject<DriveItemData | null>;
  items: DriveItemData[];
  toggleOnModifierClick: boolean;
}

export const ShiftSelectionContext = createContext<ShiftSelectionContextValue | null>(null);

interface ShiftSelectionProviderProps {
  items: DriveItemData[];
  toggleOnModifierClick: boolean;
  children: React.ReactNode;
}

export const ShiftSelectionProvider = ({
  items,
  toggleOnModifierClick,
  children,
}: ShiftSelectionProviderProps): JSX.Element => {
  const anchorRef = useRef<DriveItemData | null>(null);
  const currentFolderId = useAppSelector(storageSelectors.currentFolderId);

  useEffect(() => {
    anchorRef.current = null;
  }, [currentFolderId]);

  const value = useMemo(() => ({ anchorRef, items, toggleOnModifierClick }), [items, toggleOnModifierClick]);

  return <ShiftSelectionContext.Provider value={value}>{children}</ShiftSelectionContext.Provider>;
};

export const useShiftSelectionContext = (): ShiftSelectionContextValue | null => {
  return useContext(ShiftSelectionContext);
};
