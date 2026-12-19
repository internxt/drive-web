import { Thumbnail } from '@internxt/sdk/dist/drive/storage/types';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { downloadPublicSharedThumbnail } from 'app/share/services/share.service';
import { AdvancedSharedItem, PublicShareAccess } from 'app/share/types';
import errorService from 'services/error.service';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import PublicSharedItemList from './PublicSharedItemList';

vi.mock('app/share/services/share.service', () => ({
  downloadPublicSharedThumbnail: vi.fn(),
}));

vi.mock('services/error.service', () => ({
  default: {
    reportError: vi.fn(),
    castError: vi.fn().mockImplementation((e) => ({ message: e.message ?? 'error' })),
  },
}));

const ACCESS: PublicShareAccess = { sharingId: 'sharing-id', code: 'link-code', accessToken: 'access-token' };
const THUMBNAIL = { bucket_id: 'thumb-bucket', bucket_file: 'thumb-file' } as unknown as Thumbnail;
const OBJECT_URL = 'blob:mock-thumbnail-url';

const createItem = (overrides: Partial<AdvancedSharedItem> = {}): AdvancedSharedItem =>
  ({
    id: 1,
    uuid: 'item-uuid',
    plainName: 'photo',
    name: 'encrypted-name',
    type: 'png',
    size: '1024',
    isFolder: false,
    thumbnails: [THUMBNAIL],
    ...overrides,
  }) as unknown as AdvancedSharedItem;

const renderList = (items: AdvancedSharedItem[], onItemDoubleClicked = vi.fn()) => {
  const utils = render(
    <PublicSharedItemList
      shareItems={items}
      access={ACCESS}
      isLoading={false}
      hasError={false}
      hasMoreItems={false}
      onNextPage={vi.fn()}
      onClickItem={vi.fn()}
      onItemDoubleClicked={onItemDoubleClicked}
      selectedItems={[]}
      onSelectedItemsChanged={vi.fn()}
      sortBy={vi.fn()}
      contextMenu={[]}
    />,
  );
  return { ...utils, onItemDoubleClicked };
};

describe('PublicSharedItemList', () => {
  beforeEach(() => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue(OBJECT_URL);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  test('When an image item has a thumbnail, then the thumbnail is downloaded and rendered', async () => {
    const thumbnailBlob = new Blob(['thumbnail-bytes'], { type: 'image/png' });
    vi.mocked(downloadPublicSharedThumbnail).mockResolvedValue(thumbnailBlob);

    const { findByAltText } = renderList([createItem()]);

    const image = await findByAltText('photo.png');
    expect(image).toHaveAttribute('src', OBJECT_URL);
    expect(downloadPublicSharedThumbnail).toHaveBeenCalledWith(ACCESS, 'item-uuid', expect.any(AbortController));
  });

  test('When the item is a folder or a file type without thumbnail support, then the type icon is shown and no thumbnail is downloaded', () => {
    const folder = createItem({ id: 2, uuid: 'folder-uuid', plainName: 'docs', type: undefined, isFolder: true });
    const zip = createItem({ id: 3, uuid: 'zip-uuid', plainName: 'bundle', type: 'zip' });

    const { container } = renderList([folder, zip]);

    expect(downloadPublicSharedThumbnail).not.toHaveBeenCalled();
    expect(container.querySelector('img[src="blob:mock-thumbnail-url"]')).toBeNull();
  });

  test('When a pdf or video item has a thumbnail, then the thumbnail is downloaded', async () => {
    vi.mocked(downloadPublicSharedThumbnail).mockResolvedValue(new Blob(['thumbnail-bytes']));

    const pdf = createItem({ id: 4, uuid: 'pdf-uuid', plainName: 'report', type: 'pdf' });
    const video = createItem({ id: 5, uuid: 'video-uuid', plainName: 'clip', type: 'mp4' });

    const { findByAltText } = renderList([pdf, video]);

    await findByAltText('report.pdf');
    await findByAltText('clip.mp4');
    expect(downloadPublicSharedThumbnail).toHaveBeenCalledTimes(2);
  });

  test('when the item has no thumbnail, then no thumbnail download is attempted', () => {
    renderList([createItem({ thumbnails: [] })]);

    expect(downloadPublicSharedThumbnail).not.toHaveBeenCalled();
  });

  test('When the component unmounts after rendering a thumbnail, then the object URL is revoked', async () => {
    vi.mocked(downloadPublicSharedThumbnail).mockResolvedValue(new Blob(['thumbnail-bytes']));

    const { findByAltText, unmount } = renderList([createItem()]);
    await findByAltText('photo.png');

    unmount();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith(OBJECT_URL);
  });

  test('When the component unmounts while the thumbnail is still downloading, then the object URL is revoked on arrival', async () => {
    let resolveDownload: (blob: Blob) => void = () => undefined;
    vi.mocked(downloadPublicSharedThumbnail).mockReturnValue(
      new Promise<Blob>((resolve) => {
        resolveDownload = resolve;
      }),
    );

    const { unmount } = renderList([createItem()]);
    await waitFor(() => expect(downloadPublicSharedThumbnail).toHaveBeenCalled());
    const abortController = vi.mocked(downloadPublicSharedThumbnail).mock.calls[0][2] as AbortController;

    unmount();
    resolveDownload(new Blob(['thumbnail-bytes']));

    expect(abortController.signal.aborted).toBe(true);
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith(OBJECT_URL));
  });

  test('when the thumbnail of a listed file cannot be loaded, then the file keeps its type icon and the error is reported', async () => {
    const downloadError = new Error('download failed');
    vi.mocked(downloadPublicSharedThumbnail).mockRejectedValue(downloadError);

    const { queryByAltText } = renderList([createItem()]);

    await waitFor(() => expect(errorService.reportError).toHaveBeenCalledWith(downloadError));
    expect(queryByAltText('photo.png')).toBeNull();
  });

  test('When the download is aborted by unmounting, then the rejection is not reported as an error', async () => {
    let rejectDownload: (error: Error) => void = () => undefined;
    vi.mocked(downloadPublicSharedThumbnail).mockReturnValue(
      new Promise<Blob>((_, reject) => {
        rejectDownload = reject;
      }),
    );

    const { unmount } = renderList([createItem()]);
    await waitFor(() => expect(downloadPublicSharedThumbnail).toHaveBeenCalled());

    unmount();
    rejectDownload(new Error('aborted'));

    await new Promise((resolve) => setTimeout(resolve));
    expect(errorService.reportError).not.toHaveBeenCalled();
  });

  test('When the item name is clicked, then onItemDoubleClicked receives the item', () => {
    const item = createItem();
    const { getByTitle, onItemDoubleClicked } = renderList([item]);

    fireEvent.click(getByTitle('photo.png'));

    expect(onItemDoubleClicked).toHaveBeenCalledWith(item);
  });
});
