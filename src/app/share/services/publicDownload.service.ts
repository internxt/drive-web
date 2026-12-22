import { Network } from '@internxt/sdk/dist/network';
import { PublicDownloadLink, PublicDownloadLinksPayload } from '@internxt/sdk/dist/drive/share/types';
import { SdkFactory } from 'app/core/factory/sdk';
import { IDownloadParams } from 'app/network/download';
import { shouldUseMultipartDownload } from 'app/network/download/downloadFileBySize';
import { MultipartDownload } from 'app/network/download/MultipartDownload';
import { NetworkFacade } from 'app/network/NetworkFacade';
import envService from 'services/env.service';
import errorService from 'services/error.service';
import packageJson from '../../../../package.json';
import { PublicShareAccess } from '../types';

// The urls expire after one hour, so they are renewed before that
const LINKS_MAX_AGE_MS = 30 * 60 * 1000;

/**
 * Downloads a page of public shared files using links from Drive, requested once for the whole page.
 * Private sharings can't use this yet: their file keys have to be generated here, not by Drive.
 */
export class PublicFilesDownloader {
  private links?: Promise<PublicDownloadLink[]>;
  private requestedAt = 0;

  constructor(
    private readonly access: PublicShareAccess,
    private readonly payload: PublicDownloadLinksPayload,
  ) {}

  async downloadFile(
    fileUuid: string,
    fileSize: number,
    options?: IDownloadParams['options'],
  ): Promise<ReadableStream<Uint8Array>> {
    const { encryptionKey } = await this.getLink(fileUuid);
    const network = new NetworkFacade(this.createNetwork(fileSize));
    // The bucket key is intentionally empty: options.key overrides the key derived from it
    const bucketKey = Buffer.alloc(0);
    const downloadOptions = {
      key: Buffer.from(encryptionKey, 'hex'),
      downloadingCallback: options?.notifyProgress,
      abortController: options?.abortController,
    };

    if (shouldUseMultipartDownload(fileSize)) {
      return new MultipartDownload(network).downloadFile({
        bucketId: '',
        fileId: fileUuid,
        mnemonic: '',
        fileSize,
        options: { ...downloadOptions, bucketKey },
      });
    }

    return network.downloadWithBucketKey('', fileUuid, bucketKey, downloadOptions);
  }

  private createNetwork(fileSize: number): Network {
    const network = Network.client(
      envService.getVariable('storjBridge'),
      { clientName: 'drive-web', clientVersion: packageJson.version },
      { bridgeUser: '', userId: '' },
    );

    network.getDownloadLinks = async (bucket, fileUuid) => {
      const { urls, index, hmac } = await this.getLink(fileUuid);

      return {
        bucket,
        index,
        created: new Date(),
        version: 2,
        size: fileSize,
        shards: urls.map((url, position) => ({ url, index: position, size: 0, hash: '' })),
        hmac: hmac ? { type: 'sha512', value: hmac } : undefined,
      };
    };

    return network;
  }

  private async getLink(fileUuid: string) {
    const areLinksOld = Date.now() - this.requestedAt > LINKS_MAX_AGE_MS;

    if (!this.links || areLinksOld) {
      this.requestedAt = Date.now();
      this.links = this.requestLinks();
    }

    const links = await this.links;
    const link = links.find((link) => link.fileUuid === fileUuid);

    if (!link?.index || !link.encryptionKey) {
      throw new Error('The shared file is not available');
    }

    return { ...link, index: link.index, encryptionKey: link.encryptionKey };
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
