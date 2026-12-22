import { PublicDownloadLink, PublicDownloadLinksPayload } from '@internxt/sdk/dist/drive/share/types';
import { SdkFactory } from 'app/core/factory/sdk';
import { SharedFileNotAvailableError } from 'app/network/errors/download.errors';
import errorService from 'services/error.service';
import { PublicShareAccess } from '../types';

// The urls expire after one hour, so they are renewed before that
const LINKS_MAX_AGE_MS = 30 * 60 * 1000;

/**
 * Links of a group of files of a public sharing.
 * All of them are requested together, the first time that one is needed.
 */
export class PublicDownloadLinks {
  private links?: Promise<PublicDownloadLink[]>;
  private requestedAt = 0;

  constructor(
    private readonly access: PublicShareAccess,
    private readonly payload: PublicDownloadLinksPayload,
  ) {}

  async getLink(fileUuid: string): Promise<PublicDownloadLink> {
    const areLinksOld = Date.now() - this.requestedAt > LINKS_MAX_AGE_MS;

    if (!this.links || areLinksOld) {
      this.requestedAt = Date.now();
      this.links = this.requestLinks();
    }

    const links = await this.links;
    const fileLink = links.find((link) => link.fileUuid === fileUuid);

    if (!fileLink) {
      throw new SharedFileNotAvailableError();
    }

    return fileLink;
  }

  private async requestLinks(): Promise<PublicDownloadLink[]> {
    const { sharingId, code, accessToken } = this.access;
    const shareClient = SdkFactory.getNewApiInstance().createShareClient();

    try {
      const { links } = await shareClient.getPublicDownloadLinks(sharingId, this.payload, code, accessToken);
      return links;
    } catch (error) {
      this.links = undefined;
      throw errorService.castError(error);
    }
  }
}
