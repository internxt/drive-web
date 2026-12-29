import React, { FC, useCallback, useEffect, useMemo, useRef } from 'react';
import { connect } from 'react-redux';
import { useAppDispatch } from 'app/store/hooks';
import { fetchSortedFolderContentThunk } from 'app/store/slices/storage/storage.thunks/fetchSortedFolderContentThunk';
import InfiniteScroll from 'react-infinite-scroll-component';
import { DriveItemData } from 'app/drive/types';
import { Grid } from '@internxt/ui';
import DriveGridItemSkeleton from '../../DriveGridItemSkeleton';
import EditItemNameDialog from 'app/drive/components/EditItemNameDialog/EditItemNameDialog';
import DriveExplorerGridItem from './DriveExplorerGridItem';
import { ShiftSelectionProvider } from 'views/Drive/contexts/ShiftSelectionContext';
import { getGridVisualOrder } from '../helpers/gridVisualOrder';

interface DriveExplorerGridProps {
  folderId: string;
  isLoading: boolean;
  items: DriveItemData[];
  onEndOfScroll(): void;
  hasMoreItems: boolean;
  onHoverListItems?: (areHover: boolean) => void;
}

function loadingSkeleton(): JSX.Element[] {
  return new Array(20).fill(0).map((n) => <DriveGridItemSkeleton key={n} />);
}

const DriveExplorerGrid: FC<DriveExplorerGridProps> = (props: DriveExplorerGridProps) => {
  const [editNameItem, setEditNameItem] = React.useState<DriveItemData | null>(null);
  const dispatch = useAppDispatch();

  const onHoverListItemsRef = useRef(props.onHoverListItems);
  onHoverListItemsRef.current = props.onHoverListItems;

  const handleMouseEnter = useCallback(() => {
    onHoverListItemsRef.current?.(true);
  }, []);

  const handleMouseLeave = useCallback(() => {
    onHoverListItemsRef.current?.(false);
  }, []);

  function itemsVisualList(items: DriveItemData[]): JSX.Element[] {
    return items.map((item) => {
      const itemParentId = item.parentId || item.folderId;
      const itemKey = `'${item.isFolder ? 'folder' : 'file'}'-${item.uuid}-${itemParentId}`;

      return (
        <DriveExplorerGridItem
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          setEditNameItem={setEditNameItem}
          key={itemKey}
          item={item}
        />
      );
    });
  }

  const { isLoading, onEndOfScroll, hasMoreItems } = props;

  // Visual order matches render order: folders first, then files
  const visualItems = useMemo(() => getGridVisualOrder(props.items), [props.items]);

  const isFirstLoad = useRef(true);

  useEffect(() => {
    if (!isLoading && isFirstLoad) {
      isFirstLoad.current = false;
    }
  }, [isLoading, isFirstLoad]);

  return (
    <ShiftSelectionProvider items={visualItems} toggleOnModifierClick={true}>
      {isLoading && isFirstLoad.current ? (
        <Grid className="grow">{loadingSkeleton()}</Grid>
      ) : (
        <div
          id="scrollableList"
          className="h-full w-full overflow-x-hidden py-6"
          style={{ overflowY: 'auto', scrollbarGutter: 'stable' }}
        >
          {editNameItem && (
            <EditItemNameDialog
              item={editNameItem}
              isOpen={true}
              onSuccess={() => {
                dispatch(fetchSortedFolderContentThunk(props.folderId));
              }}
              onClose={() => {
                setEditNameItem(null);
              }}
            />
          )}
          <InfiniteScroll
            dataLength={visualItems.length}
            next={onEndOfScroll}
            hasMore={hasMoreItems}
            loader={<Grid>{loadingSkeleton()}</Grid>}
            scrollableTarget="scrollableList"
            className="z-0 grow"
            style={{ overflow: 'visible' }}
            scrollThreshold={0.6}
          >
            <Grid>{itemsVisualList(visualItems)}</Grid>
          </InfiniteScroll>
        </div>
      )}
    </ShiftSelectionProvider>
  );
};

export default connect()(DriveExplorerGrid);
