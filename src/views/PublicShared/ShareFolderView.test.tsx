import { stringUtils } from '@internxt/lib';
import { AppError } from '@internxt/sdk';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { match } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { downloadPublicSharedFolder, getPublicSharingMeta } from 'app/share/services/share.service';
import { PublicShareAccess } from 'app/share/types';
import ShareFolderView from './ShareFolderView';

vi.mock('app/store/hooks', () => ({
  useAppSelector: vi.fn().mockReturnValue(false),
  useAppDispatch: vi.fn(),
}));

vi.mock('app/i18n/provider/TranslationProvider', () => ({
  useTranslationContext: () => ({ translate: (key: string) => key }),
}));

vi.mock('app/share/services/share.service', () => ({
  default: {
    getPublicSharedItemInfo: vi.fn().mockResolvedValue({ plainName: 'Holiday', size: 0 }),
    getSharedFolderSize: vi.fn().mockResolvedValue({ size: 0 }),
  },
  getPublicSharingMeta: vi.fn(),
  downloadPublicSharedFolder: vi.fn(),
}));

vi.mock('./components', () => ({
  SendBanner: () => null,
  PublicSharedFolderContent: ({ access }: { access: PublicShareAccess }) => (
    <span data-testid="content-access">{JSON.stringify(access)}</span>
  ),
  ShareItemPwdView: ({
    onPasswordSubmitted,
    setItemPassword,
  }: {
    onPasswordSubmitted: (password: string) => Promise<void>;
    setItemPassword: (password: string) => void;
  }) => (
    <>
      <button onClick={() => setItemPassword('secret')}>type-password</button>
      <button onClick={() => onPasswordSubmitted('secret')}>submit-password</button>
    </>
  ),
}));

const SHARING_ID = 'f32a91da-c799-4e13-aa17-8c4d9e0323c9';

const routeMatch: match<{ token: string; code: string }> = {
  params: { token: SHARING_ID.replaceAll('-', ''), code: 'plain-code' },
  isExact: true,
  path: '',
  url: '',
};

const sharingMeta = { id: 'folder-id', item: { uuid: 'folder-uuid', plainName: 'Holiday' } };

const viewProps = { match: routeMatch } as Parameters<typeof ShareFolderView>[0];

const renderView = () => render(<ShareFolderView {...viewProps} />);

describe('Public shared folder view', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPublicSharingMeta).mockResolvedValue(sharingMeta as never);
  });

  test('when the visitor types the share password and opens the content, then the content is accessed with the link code and the access token issued for it', async () => {
    vi.mocked(getPublicSharingMeta)
      .mockRejectedValueOnce(new AppError('Forbidden', 403))
      .mockResolvedValueOnce({ ...sharingMeta, accessToken: 'access-token' } as never);
    const { findByText, getByText, getByTestId } = renderView();

    fireEvent.click(await findByText('type-password'));
    fireEvent.click(getByText('submit-password'));
    fireEvent.click(await findByText('actions.view'));

    expect(JSON.parse(getByTestId('content-access').textContent as string)).toStrictEqual({
      sharingId: stringUtils.decodeV4Uuid(routeMatch.params.token),
      code: 'plain-code',
      accessToken: 'access-token',
    });
  });

  test('when download access is denied for the whole folder, then the main download button ends in the error state instead of the success banner', async () => {
    vi.mocked(downloadPublicSharedFolder).mockRejectedValue(new Error('This link is no longer available'));
    const { findByText, getByText, queryByText } = renderView();

    fireEvent.click(await findByText('actions.download'));

    expect(await findByText('This link is no longer available')).toBeInTheDocument();
    expect(getByText('Shared files no longer available')).toBeInTheDocument();
    expect(queryByText('actions.downloaded')).not.toBeInTheDocument();
    await waitFor(() => expect(downloadPublicSharedFolder).toHaveBeenCalledTimes(1));
  });
});
