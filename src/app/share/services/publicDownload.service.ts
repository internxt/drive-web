import { Network } from '@internxt/sdk/dist/network';
import { PublicDownloadLink, PublicDownloadLinksPayload } from '@internxt/sdk/dist/drive/share/types';
import { SdkFactory } from 'app/core/factory/sdk';
import { shouldUseMultipartDownload } from 'app/network/download/downloadFileBySize';
import { MultipartDownload } from 'app/network/download/MultipartDownload';
import { DownloadFileOptions } from 'app/network/download/v2';
import { NetworkFacade } from 'app/network/NetworkFacade';
import envService from 'services/env.service';
import errorService from 'services/error.service';
import packageJson from '../../../../package.json';
import { PublicSharingAuth } from '../types';

// The urls expire after one hour, so they are renewed before that
const LINKS_MAX_AGE_MS = 30 * 60 * 1000;

// Limit of the Drive endpoint
export const MAX_FILES_PER_LINKS_REQUEST = 50;

interface RequestedLinks {
  links: PublicDownloadLink[];
  retriedLinks: Promise<PublicDownloadLink[]>;
}

/**
 * Downloads public shared files individually, but requests the links of the whole group together.
 * All the files must belong to the same folder, because the request accepts a single folder token.
 */
export class PublicFilesDownloader {
  private links?: Promise<RequestedLinks>;
  private linksRequestedAt = 0;

  constructor(
    private readonly sharingAuth: PublicSharingAuth,
    private readonly linksPayload: PublicDownloadLinksPayload,
  ) {}

  async downloadFile(
    fileUuid: string,
    fileSize: number,
    options?: DownloadFileOptions,
  ): Promise<ReadableStream<Uint8Array>> {
    const { urls, encryptionKey } = await this.getFileLink(fileUuid);
    const networkFacade = new NetworkFacade(this.createNetworkWithDriveLinks(fileSize));
    // The bucket key is intentionally empty: options.key overrides the key derived from it
    const emptyBucketKey = Buffer.alloc(0);
    const downloadOptions = {
      key: Buffer.from(encryptionKey, 'hex'),
      downloadingCallback: options?.notifyProgress,
      abortController: options?.abortController,
    };

    // Old files can be split in several urls, which can't be downloaded by ranges
    if (shouldUseMultipartDownload(fileSize) && urls.length === 1) {
      return new MultipartDownload(networkFacade).downloadFile({
        bucketId: '',
        fileId: fileUuid,
        mnemonic: '',
        fileSize,
        options: { ...downloadOptions, bucketKey: emptyBucketKey },
      });
    }

    return networkFacade.downloadWithBucketKey('', fileUuid, emptyBucketKey, downloadOptions);
  }

  // Replaces only the links request to the bridge, to reuse the download and decryption of NetworkFacade
  private createNetworkWithDriveLinks(fileSize: number): Network {
    const network = Network.client(
      envService.getVariable('storjBridge'),
      { clientName: 'drive-web', clientVersion: packageJson.version },
      { bridgeUser: '', userId: '' },
    );

    // Called for every chunk of large files, so the links are renewed if they get old
    network.getDownloadLinks = async (bucket, fileUuid) => {
      const { urls, index, hmac } = await this.getFileLink(fileUuid);

      return {
        bucket,
        index,
        created: new Date(),
        // The SDK rejects version 1
        version: 2,
        size: fileSize,
        shards: urls.map((url, shardIndex) => ({ url, index: shardIndex, size: 0, hash: '' })),
        hmac: hmac ? { type: 'sha512', value: hmac } : undefined,
      };
    };

    return network;
  }

  private async getFileLink(fileUuid: string) {
    const shouldRenewLinks = Date.now() - this.linksRequestedAt > LINKS_MAX_AGE_MS;

    if (!this.links || shouldRenewLinks) {
      this.linksRequestedAt = Date.now();
      this.links = this.requestLinks();
    }

    const { links, retriedLinks } = await this.links;
    const isRequestedFile = (link: PublicDownloadLink) => link.fileUuid === fileUuid;
    const fileLink = links.find(isRequestedFile) ?? (await retriedLinks).find(isRequestedFile);

    if (!fileLink?.index || !fileLink.encryptionKey) {
      throw new Error('The shared file is not available');
    }

    return { ...fileLink, index: fileLink.index, encryptionKey: fileLink.encryptionKey };
  }

  private async requestLinks(): Promise<RequestedLinks> {
    const { sharingId, code, accessToken } = this.sharingAuth;
    const shareClient = SdkFactory.getNewApiInstance().createShareClient();
    const getLinks = (fileUuids: string[]) =>
      shareClient.getPublicDownloadLinks(sharingId, { ...this.linksPayload, fileUuids }, code, accessToken);
    const retryLinks = async (fileUuids: string[]) => {
      try {
        const { links } = await getLinks(fileUuids);
        return links;
      } catch (error) {
        errorService.reportError(error);
        return [];
      }
    };

    try {
      const { links, failed } = await getLinks(this.linksPayload.fileUuids).catch((error) => {
        if (!errorService.isServerError(error)) {
          throw error;
        }

        return getLinks(this.linksPayload.fileUuids);
      });
      // Retried only once and not awaited, so the files that already have a link don't wait for it
      const retriedLinks = failed.length > 0 ? retryLinks(failed) : Promise.resolve([]);

      return { links, retriedLinks };
    } catch (error) {
      this.links = undefined;
      throw errorService.castError(error);
    }
  }
}
