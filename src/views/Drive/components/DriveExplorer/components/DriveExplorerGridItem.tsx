import { createRef, memo, useEffect, useRef, useState } from 'react';
import UilEllipsisH from '@iconscout/react-unicons/icons/uil-ellipsis-h';
import { items } from '@internxt/lib';

import DriveItemDropdownActions from '../../DriveItemDropdownActions';
import iconService from 'app/drive/services/icon.service';
import { DriveExplorerItemProps } from '../types';
import {
  useDriveItemActions,
  useDriveItemDrag,
  useDriveItemDrop,
  useIsDriveItemEditingName,
  useIsDriveItemSelected,
} from '../../../hooks';

import './DriveExplorerGridItem.scss';
import { Menu, MenuButton, MenuItems } from '@headlessui/react';
import { HOTKEYS, useAppHotkey } from 'hooks';
import { moveItemsToTrash } from '../../../../../views/Trash/services';
import transformItemService from 'app/drive/services/item-transform.service';

const DriveExplorerGridItem = (props: DriveExplorerItemProps): JSX.Element => {
  const [itemRef] = useState(createRef<HTMLDivElement>());
  const itemButton = useRef<HTMLButtonElement | null>(null);
  const [lastRowItem, setLastRowItem] = useState(false);
  const { item } = props;
  const isSelected = useIsDriveItemSelected(item);
  const isEditing = useIsDriveItemEditingName(item);
  const { onNameClicked, onItemClicked, onItemDoubleClicked, downloadAndSetThumbnail } = useDriveItemActions(
    props.item,
  );
  const { connectDragSource, isDraggingThisItem } = useDriveItemDrag(item);
  const { connectDropTarget, isDraggingOverThisItem } = useDriveItemDrop(item);
  const ṣpanDisplayClass: string = isEditing ? 'hidden' : 'block';

  const isDraggingClassNames: string = isDraggingThisItem ? 'opacity-50' : '';
  const isDraggingOverClassNames: string = isDraggingOverThisItem ? 'drag-over-effect' : '';
  const selectedClassNames: string = isSelected ? 'bg-primary/10 grid-item-shadow' : '';
  const ItemIconComponent = iconService.getItemIcon(item.isFolder, item.type);

  const handleContextMenu = () => {
    const itemElement = itemRef.current;

    if (!itemElement) return;

    const rect = itemElement.getBoundingClientRect();
    const screenWidth = window.innerWidth;

    const menuLeft = rect.right;
    const menuRight = menuLeft + 100;

    if (menuRight > screenWidth) {
      setLastRowItem(true);
    } else {
      setLastRowItem(false);
    }
  };

  useEffect(() => {
    downloadAndSetThumbnail();
  }, [item]);

  useAppHotkey(HOTKEYS.moveToTrash, () => moveItemsToTrash([item]), { enabled: isSelected });
  useAppHotkey(HOTKEYS.rename, () => props.setEditNameItem?.(item), { enabled: isSelected });

  const handleRightClick = (e) => {
    e.preventDefault();
    handleContextMenu();
    if (isSelected) {
      itemButton.current?.click();
    } else {
      onItemClicked();
      setTimeout(() => {
        itemButton.current?.click();
      }, 100);
    }
  };

  const template = connectDropTarget(
    <div
      role="none"
      ref={itemRef}
      className={`${selectedClassNames} ${isDraggingOverClassNames} ${isDraggingClassNames}
        group relative box-border flex min-h-0 aspect-square flex-col rounded-lg p-4 hover:bg-gray-1`}
      onContextMenu={handleRightClick}
      onClick={onItemClicked}
      onMouseDown={(e) => {
        if (e.shiftKey) {
          e.preventDefault();
        }
      }}
      onDoubleClick={onItemDoubleClicked}
      onMouseEnter={props.onMouseEnter}
      onMouseLeave={props.onMouseLeave}
      draggable={false}
      onKeyDown={() => {}}
    >
      <Menu as="div" className="absolute right-2 top-2 z-10">
        {({ open }) => (
          <div className="relative">
            <MenuButton
              id="dropdown-basic"
              ref={itemButton}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  handleContextMenu();
                }
              }}
              onClick={(e) => {
                handleContextMenu();
                if (isSelected) {
                  e.stopPropagation();
                }
              }}
              className="h-5 w-5 cursor-pointer rounded-1/2 bg-white font-bold text-primary opacity-0 transition group-hover:opacity-100 outline-none"
            >
              <UilEllipsisH className="h-full w-full" />
            </MenuButton>
            <MenuItems
              className="outline-none"
              data-tooltip-place="top"
              style={{
                position: 'absolute',
                zIndex: 999,
                right: lastRowItem ? 5 : 'auto',
              }}
            >
              <DriveItemDropdownActions openDropdown={open} item={item} />
            </MenuItems>
          </div>
        )}
      </Menu>
      <div className="flex min-h-0 w-full flex-1 items-center justify-center drop-shadow-soft">
        {item.currentThumbnail ? (
          <div className="h-full w-full">
            <img
              className="h-full max-h-full w-full max-w-full object-contain object-center pt-5"
              src={item.currentThumbnail.urlObject}
              alt={transformItemService.getItemPlainNameWithExtension(item) ?? items.getItemDisplayName(item)}
            />
          </div>
        ) : (
          <ItemIconComponent className="m-auto h-1/2 w-1/2" />
        )}
      </div>
      <div className="mt-3 shrink-0 text-center">
        <div className="mb-1">
          <span
            role="none"
            onKeyDown={() => {}}
            data-test={`${item.isFolder ? 'folder' : 'file'}-name`}
            className={`${ṣpanDisplayClass} cursor-pointer overflow-hidden text-ellipsis whitespace-nowrap px-1 text-base text-gray-100 hover:underline`}
            onClick={onNameClicked}
            title={transformItemService.getItemPlainNameWithExtension(item) ?? items.getItemDisplayName(item)}
          >
            {transformItemService.getItemPlainNameWithExtension(item) ?? items.getItemDisplayName(item)}
          </span>
        </div>
      </div>
    </div>,
  );

  return (isEditing ? template : connectDragSource(template)) as JSX.Element;
};

export default memo(DriveExplorerGridItem);
