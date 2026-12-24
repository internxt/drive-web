import { Page, Request, Route } from '@playwright/test';
import { randomBytes, randomUUID } from 'crypto';
import { BASE_API_URL, loggedUser, mockAuthRoutes } from './authRouteMocks';

const OLD_API_URL = process.env.REACT_APP_API_URL;
const PAYMENTS_API_URL = process.env.REACT_APP_PAYMENTS_API_URL;
const BRIDGE_URL = process.env.REACT_APP_STORJ_BRIDGE;
const SHARDS_URL = 'https://e2e-shards.internxt.test';

const FOLDER_CONTENT_UUID_PATTERN = /\/folders\/content\/([^/?]+)/;
const CURSOR_LISTING_PATTERN = /\/folders\/v2\/content\/([^/?]+)\/(folders|files)/;
const FILE_META_UUID_PATTERN = /\/files\/([^/]+)\/meta/;
const BRIDGE_FILE_INFO_ID_PATTERN = /\/files\/([^/]+)\/info/;
const FOLDER_NAVIGATION_UUID_PATTERN = /\/folders\/([^/?]+)\/(meta|ancestors)/;
const FILES_LISTING_PATH = '/files/';
const START_UPLOAD_PATH = '/files/start';
const FINISH_UPLOAD_PATH = '/files/finish';
const FILES_EXISTENCE_PATH = '/files/existence';
const FOLDERS_EXISTENCE_PATH = '/folders/existence';

const HTTP_METHOD = { get: 'GET', post: 'POST', put: 'PUT', patch: 'PATCH' };
const HTTP_NOT_FOUND = 404;
const HTTP_INTERNAL_SERVER_ERROR = 500;
const SHARD_CONTENT_TYPE = 'application/octet-stream';

const BRIDGE_FILE_VERSION = 2;
const BRIDGE_FILE_ID_BYTES = 12;
const FIRST_UPLOADED_FILE_ID = 5000;
const FIRST_THUMBNAIL_ID = 9000;
const FIRST_CREATED_FOLDER_ID = 1000;
const EXISTING_FILE_SIZE = 1024;
const ITEM_TIMESTAMP = '2026-08-01T10:00:00.000Z';
const ITEM_STATUS = 'EXISTS';
const TRASHED_ITEM_STATUS = 'TRASHED';
const TRASH_PAGE_DEFAULT_LIMIT = 50;

const MEGABYTE = 1024 ** 2;
const GIGABYTE = 1024 ** 3;
const MAX_UPLOAD_FILE_SIZE = 20 * GIGABYTE;
const MAX_SPACE_BYTES = 10 * GIGABYTE;
const USED_SPACE_BYTES = 3072;
const MAX_FILE_VERSIONS = 5;
const VERSIONING_MAX_FILE_SIZE = 20 * MEGABYTE;

const NO_DUPLICATES = { existentFiles: [], existentFolders: [] };
const buildBootstrapResponses = (isVersioningEnabled: boolean): Record<string, unknown> => ({
  'workspaces/': { availableWorkspaces: [], pendingWorkspaces: [] },
  'sharings/invites**': { invites: [] },
  'sharings/roles': [],
  'files/limits': {
    versioning: {
      enabled: isVersioningEnabled,
      maxVersions: MAX_FILE_VERSIONS,
      maxFileSize: VERSIONING_MAX_FILE_SIZE,
    },
    maxUploadFileSize: MAX_UPLOAD_FILE_SIZE,
  },
  'users/limit': { maxSpaceBytes: MAX_SPACE_BYTES },
  'users/usage': { drive: USED_SPACE_BYTES, backups: 0, total: USED_SPACE_BYTES },
  'users/me/upload-status': { hasUploadedFiles: true },
  'users/avatar/refresh': { avatar: null },
  'referral/enabled': { enabled: false },
});

type RouteHandler = (route: Route, request: Request) => Promise<void>;
type FileEntryRequest = {
  fileId: string;
  type: string;
  size: number;
  plainName: string;
  bucket: string;
  folderUuid: string;
};
type ThumbnailEntryRequest = {
  bucketFile: string;
  bucketId: string;
  fileUuid: string;
  type: string;
  size: number;
  maxWidth: number;
  maxHeight: number;
  encryptVersion: string;
};
type FinishUploadRequest = {
  index: string;
  shards: { hash: string; uuid: string }[];
  hmac?: { type: string; value: string };
};

type ExistenceCheckRequest = { files: { plainName: string; type: string }[] };
type FolderExistenceCheckRequest = { plainNames: string[] };
type ReplaceFileRequest = { fileId: string; size: number };
export type TrashRequest = { items: { uuid: string; type: string }[] };
export type MoveRequest = { uuid: string; destinationFolder: string; name?: string };
export type CreateFolderRequest = { plainName: string; parentFolderUuid: string };

export const ROOT_FOLDER_UUID: string = loggedUser.user.rootFolderId;

/**
 * Uploads only reach the bridge, and so `fileEntries`, in Chromium: Playwright cannot route
 * the bridge CORS preflight in Firefox.
 */
type RecordedRequests = {
  fileEntries: FileEntryRequest[];
  thumbnailEntries: ThumbnailEntryRequest[];
  downloadedFileIds: string[];
  trash: TrashRequest[];
  moves: MoveRequest[];
  createdFolders: CreateFolderRequest[];
  replacedFileUuids: string[];
  rejectedMoves: MoveRequest[];
};
export type MockedDriveOptions = {
  files?: ExistingFile[];
  folders?: ExistingFolder[];
  trashedFiles?: TrashedFile[];
  declaredSizes?: Record<string, number>;
  isVersioningEnabled?: boolean;
  /** Moves of these files are answered with a server error and recorded in `rejectedMoves`. */
  failingMoveUuids?: string[];
};

const buildThumbnail = (id: number, fileId: number, entry: ThumbnailEntryRequest) => ({
  id,
  file_id: fileId,
  max_width: entry.maxWidth,
  max_height: entry.maxHeight,
  type: entry.type,
  size: entry.size,
  bucket_id: entry.bucketId,
  bucket_file: entry.bucketFile,
  encrypt_version: entry.encryptVersion,
});
type StoredThumbnail = ReturnType<typeof buildThumbnail>;

const toCamelCaseThumbnail = ({
  file_id,
  max_width,
  max_height,
  bucket_id,
  bucket_file,
  encrypt_version,
  ...thumbnail
}: StoredThumbnail) => ({
  ...thumbnail,
  fileId: file_id,
  maxWidth: max_width,
  maxHeight: max_height,
  bucketId: bucket_id,
  bucketFile: bucket_file,
  encryptVersion: encrypt_version,
});

const buildFile = (
  id: number,
  { fileId, type, size, plainName, bucket, folderUuid }: FileEntryRequest,
  uuid: string = randomUUID(),
) => {
  const thumbnails: StoredThumbnail[] = [];

  return {
    id,
    uuid,
    fileId,
    name: plainName,
    plainName,
    plain_name: plainName,
    type,
    size,
    bucket,
    folderUuid,
    createdAt: ITEM_TIMESTAMP,
    updatedAt: ITEM_TIMESTAMP,
    status: ITEM_STATUS,
    thumbnails,
  };
};
type StoredFile = ReturnType<typeof buildFile>;

export const buildExistingFile = (id: number, plainName: string, type: string, folderUuid = ROOT_FOLDER_UUID) =>
  buildFile(
    id,
    {
      fileId: `existing-bridge-file-${id}`,
      type,
      size: EXISTING_FILE_SIZE,
      plainName,
      bucket: loggedUser.user.bucket,
      folderUuid,
    },
    `existing-file-uuid-${id}`,
  );
export type ExistingFile = StoredFile;

const toTrashedFile = (file: ExistingFile, originalFolderUuid: string) => ({
  ...file,
  status: TRASHED_ITEM_STATUS,
  parent: { uuid: originalFolderUuid, status: ITEM_STATUS },
});

export const buildTrashedFile = (id: number, plainName: string, type: string, originalFolderUuid = ROOT_FOLDER_UUID) =>
  toTrashedFile(buildExistingFile(id, plainName, type, originalFolderUuid), originalFolderUuid);
export type TrashedFile = ReturnType<typeof buildTrashedFile>;

export const buildExistingFolder = (id: number, plainName: string, parentUuid = ROOT_FOLDER_UUID) => ({
  id,
  uuid: `existing-folder-uuid-${id}`,
  name: plainName,
  plainName,
  plain_name: plainName,
  parentUuid,
  parentId: null,
  bucket: loggedUser.user.bucket,
  createdAt: ITEM_TIMESTAMP,
  updatedAt: ITEM_TIMESTAMP,
  deleted: false,
  removed: false,
});
export type ExistingFolder = ReturnType<typeof buildExistingFolder>;

const ROOT_FOLDER: ExistingFolder = { ...buildExistingFolder(0, 'Drive', ''), uuid: ROOT_FOLDER_UUID };

/**
 * Trashing, creating and moving update it, so follow-up listings and existence checks
 * see the new state.
 */
class InMemoryDrive {
  private files: StoredFile[];
  private folders: ExistingFolder[];
  private trashedFiles: TrashedFile[];
  private readonly declaredSizes: Record<string, number>;
  private uploadedFilesCount = 0;
  private thumbnailsCount = 0;
  private createdFoldersCount = 0;

  constructor({ files = [], folders = [], trashedFiles = [], declaredSizes = {} }: MockedDriveOptions) {
    this.files = structuredClone(files);
    this.folders = structuredClone(folders);
    this.trashedFiles = structuredClone(trashedFiles);
    this.declaredSizes = declaredSizes;
  }

  trashedFilesPage(offset: number, limit: number) {
    return this.trashedFiles.slice(offset, offset + limit).map((file) => ({
      ...file,
      parent: { ...file.parent, plainName: this.findFolder(file.parent.uuid)?.plainName },
    }));
  }

  moveFile({ uuid, destinationFolder, name }: MoveRequest) {
    const file = [...this.files, ...this.trashedFiles].find((candidate) => candidate.uuid === uuid);
    if (!file) return;

    const movedFile: ExistingFile = {
      ...buildExistingFile(file.id, name ?? file.plainName, file.type, destinationFolder),
      uuid: file.uuid,
      fileId: file.fileId,
    };

    this.files = this.files.filter((candidate) => candidate.uuid !== uuid);
    this.trashedFiles = this.trashedFiles.filter((candidate) => candidate.uuid !== uuid);
    this.files.push(movedFile);
  }

  filesIn(folderUuid: string) {
    return this.files.filter((file) => file.folderUuid === folderUuid);
  }

  existingFilesIn(folderUuid: string, candidates: ExistenceCheckRequest['files']) {
    return this.filesIn(folderUuid).filter((existing) =>
      candidates.some(({ plainName, type }) => plainName === existing.plainName && type === existing.type),
    );
  }

  foldersIn(folderUuid: string) {
    return this.folders.filter((folder) => folder.parentUuid === folderUuid);
  }

  existingFoldersIn(folderUuid: string, plainNames: string[]) {
    return this.foldersIn(folderUuid).filter((existing) => plainNames.includes(existing.plainName));
  }

  findFolder(folderUuid: string) {
    return this.folders.find((folder) => folder.uuid === folderUuid);
  }

  ancestorsOf(folderUuid: string) {
    const ancestors: ExistingFolder[] = [];
    let folder = this.findFolder(folderUuid);

    while (folder) {
      ancestors.push(folder);
      folder = this.findFolder(folder.parentUuid);
    }

    return [...ancestors, ROOT_FOLDER];
  }

  createFolder({ plainName, parentFolderUuid }: CreateFolderRequest) {
    const folder = buildExistingFolder(FIRST_CREATED_FOLDER_ID + this.createdFoldersCount, plainName, parentFolderUuid);
    this.createdFoldersCount += 1;
    this.folders.push(folder);
    return folder;
  }

  trash(uuids: string[]) {
    const trashed = new Set(uuids);
    const newlyTrashedFiles = this.files
      .filter((file) => trashed.has(file.uuid))
      .map((file) => toTrashedFile(file, file.folderUuid));

    this.trashedFiles.push(...newlyTrashedFiles);
    this.files = this.files.filter((file) => !trashed.has(file.uuid));
    this.folders = this.folders.filter((folder) => !trashed.has(folder.uuid));
  }

  findFile(uuid: string) {
    return this.files.find((file) => file.uuid === uuid);
  }

  addFile(entry: FileEntryRequest) {
    const size = this.declaredSizes[entry.plainName] ?? entry.size;
    const file = buildFile(FIRST_UPLOADED_FILE_ID + this.uploadedFilesCount, { ...entry, size });
    this.uploadedFilesCount += 1;
    this.files.push(file);
    return file;
  }

  replaceFile(uuid: string, { fileId, size }: ReplaceFileRequest) {
    const file = this.findFile(uuid);
    if (!file) return undefined;

    file.fileId = fileId;
    file.size = size;
    return file;
  }

  addThumbnail(entry: ThumbnailEntryRequest) {
    const file = this.findFile(entry.fileUuid);
    if (!file) return undefined;

    this.thumbnailsCount += 1;
    const thumbnail = buildThumbnail(FIRST_THUMBNAIL_ID + this.thumbnailsCount, file.id, entry);
    file.thumbnails.push(thumbnail);
    return thumbnail;
  }
}

class InMemoryBridge {
  private readonly shards = new Map<string, Buffer>();
  private readonly files = new Map<string, FinishUploadRequest>();

  startUpload() {
    const uuid = randomUUID();
    return { index: 0, uuid, url: `${SHARDS_URL}/${uuid}`, urls: null };
  }

  storeShard(uuid: string, content: Buffer) {
    this.shards.set(uuid, content);
  }

  readShard(uuid: string) {
    return this.shards.get(uuid);
  }

  finishUpload(upload: FinishUploadRequest) {
    const id = randomBytes(BRIDGE_FILE_ID_BYTES).toString('hex');
    this.files.set(id, upload);
    return { id, index: upload.index, bucket: loggedUser.user.bucket };
  }

  fileInfo(id: string) {
    const upload = this.files.get(id);
    if (!upload) return undefined;

    const shards = upload.shards.map(({ hash, uuid }, index) => ({
      index,
      hash,
      size: this.readShard(uuid)?.length ?? 0,
      url: `${SHARDS_URL}/${uuid}`,
    }));

    return {
      id,
      bucket: loggedUser.user.bucket,
      index: upload.index,
      hmac: upload.hmac,
      version: BRIDGE_FILE_VERSION,
      size: shards.reduce((total, shard) => total + shard.size, 0),
      shards,
    };
  }
}

const firstCapture = (pattern: RegExp, url: string) => pattern.exec(url)?.[1] ?? '';

const fulfillNotFound = (route: Route) => route.fulfill({ status: HTTP_NOT_FOUND });

const fulfillJsonIfFound = (route: Route, body: object | undefined) =>
  body ? route.fulfill({ json: body }) : fulfillNotFound(route);

const mockRouteForMethod = (page: Page, url: string, method: string, handler: RouteHandler) =>
  page.route(url, (route, request) => (request.method() === method ? handler(route, request) : route.fallback()));

const mockAppBootstrapCalls = async (page: Page, isVersioningEnabled: boolean) => {
  for (const baseUrl of [BASE_API_URL, OLD_API_URL, PAYMENTS_API_URL]) {
    await page.route(`${baseUrl}/**`, (route) => route.fulfill({ json: {} }));
  }

  for (const [path, body] of Object.entries(buildBootstrapResponses(isVersioningEnabled))) {
    await page.route(`${BASE_API_URL}/${path}`, (route) => route.fulfill({ json: body }));
  }
};

const fulfillExistenceCheck = (route: Route, request: Request, drive: InMemoryDrive) => {
  const url = request.url();
  const folderUuid = firstCapture(FOLDER_CONTENT_UUID_PATTERN, url);

  if (url.endsWith(FILES_EXISTENCE_PATH)) {
    const { files } = request.postDataJSON() as ExistenceCheckRequest;
    return route.fulfill({ json: { existentFiles: drive.existingFilesIn(folderUuid, files) } });
  }
  if (url.endsWith(FOLDERS_EXISTENCE_PATH)) {
    const { plainNames } = request.postDataJSON() as FolderExistenceCheckRequest;
    return route.fulfill({ json: { existentFolders: drive.existingFoldersIn(folderUuid, plainNames) } });
  }
  return route.fulfill({ json: NO_DUPLICATES });
};

const mockFolderContentRoutes = async (page: Page, drive: InMemoryDrive) => {
  const folderContentUrl = `${BASE_API_URL}/folders/content/**`;

  await mockRouteForMethod(page, folderContentUrl, HTTP_METHOD.get, (route, request) => {
    const url = request.url();
    const folderUuid = firstCapture(FOLDER_CONTENT_UUID_PATTERN, url);
    const isFilesListing = url.includes(FILES_LISTING_PATH);
    return route.fulfill({
      json: isFilesListing ? { files: drive.filesIn(folderUuid) } : { folders: drive.foldersIn(folderUuid) },
    });
  });
  await mockRouteForMethod(page, folderContentUrl, HTTP_METHOD.post, (route, request) =>
    fulfillExistenceCheck(route, request, drive),
  );
};

const mockCursorFolderContentRoute = (page: Page, drive: InMemoryDrive) =>
  mockRouteForMethod(page, `${BASE_API_URL}/folders/v2/content/**`, HTTP_METHOD.get, (route, request) => {
    const url = new URL(request.url());
    const [, folderUuid, itemType] = CURSOR_LISTING_PATTERN.exec(url.pathname) ?? [];
    const isFilesListing = itemType === 'files';
    const items = isFilesListing ? drive.filesIn(folderUuid) : drive.foldersIn(folderUuid);
    const start = Number(url.searchParams.get('cursor') ?? 0);
    const end = start + Number(url.searchParams.get('limit'));
    const nextCursor = end < items.length ? String(end) : null;
    const pageItems = items.slice(start, end);
    const listedItems = isFilesListing
      ? (pageItems as StoredFile[]).map((file) => ({ ...file, thumbnails: file.thumbnails.map(toCamelCaseThumbnail) }))
      : pageItems;

    return route.fulfill({ json: { [itemType]: listedItems, nextCursor } });
  });

const mockFolderNavigationRoutes = async (page: Page, drive: InMemoryDrive) => {
  await mockRouteForMethod(page, `${BASE_API_URL}/folders/*/meta`, HTTP_METHOD.get, (route, request) =>
    fulfillJsonIfFound(route, drive.findFolder(firstCapture(FOLDER_NAVIGATION_UUID_PATTERN, request.url()))),
  );
  await mockRouteForMethod(page, `${BASE_API_URL}/folders/*/ancestors`, HTTP_METHOD.get, (route, request) =>
    route.fulfill({ json: drive.ancestorsOf(firstCapture(FOLDER_NAVIGATION_UUID_PATTERN, request.url())) }),
  );
};

const mockFileEntryRoutes = async (page: Page, drive: InMemoryDrive, requests: RecordedRequests) => {
  await mockRouteForMethod(page, `${BASE_API_URL}/files`, HTTP_METHOD.post, (route, request) => {
    const fileEntry = request.postDataJSON() as FileEntryRequest;
    requests.fileEntries.push(fileEntry);
    return route.fulfill({ json: drive.addFile(fileEntry) });
  });

  await mockRouteForMethod(page, `${BASE_API_URL}/files/thumbnail`, HTTP_METHOD.post, (route, request) => {
    const thumbnailEntry = request.postDataJSON() as ThumbnailEntryRequest;
    requests.thumbnailEntries.push(thumbnailEntry);
    return fulfillJsonIfFound(route, drive.addThumbnail(thumbnailEntry));
  });

  await mockRouteForMethod(page, `${BASE_API_URL}/files/*/meta`, HTTP_METHOD.get, (route, request) =>
    fulfillJsonIfFound(route, drive.findFile(firstCapture(FILE_META_UUID_PATTERN, request.url()))),
  );
};

const mockCreateFolderRoute = (page: Page, drive: InMemoryDrive, requests: RecordedRequests) =>
  mockRouteForMethod(page, `${BASE_API_URL}/folders`, HTTP_METHOD.post, (route, request) => {
    const createFolderRequest = request.postDataJSON() as CreateFolderRequest;
    requests.createdFolders.push(createFolderRequest);
    return route.fulfill({ json: drive.createFolder(createFolderRequest) });
  });

const mockMoveFileRoute = (page: Page, drive: InMemoryDrive, requests: RecordedRequests, failingMoveUuids: string[]) =>
  mockRouteForMethod(page, `${BASE_API_URL}/files/*`, HTTP_METHOD.patch, (route, request) => {
    const uuid = request.url().split('/').pop() ?? '';
    const { destinationFolder, name } = request.postDataJSON() as Omit<MoveRequest, 'uuid'>;
    const moveRequest: MoveRequest = name ? { uuid, destinationFolder, name } : { uuid, destinationFolder };

    if (failingMoveUuids.includes(uuid)) {
      requests.rejectedMoves.push(moveRequest);
      return route.fulfill({ status: HTTP_INTERNAL_SERVER_ERROR, json: { message: 'Internal Server Error' } });
    }

    drive.moveFile(moveRequest);
    requests.moves.push(moveRequest);
    return route.fulfill({ json: {} });
  });

const mockReplaceFileRoute = (page: Page, drive: InMemoryDrive, requests: RecordedRequests) =>
  mockRouteForMethod(page, `${BASE_API_URL}/files/*`, HTTP_METHOD.put, (route, request) => {
    const uuid = request.url().split('/').pop() ?? '';
    requests.replacedFileUuids.push(uuid);
    return fulfillJsonIfFound(route, drive.replaceFile(uuid, request.postDataJSON() as ReplaceFileRequest));
  });

const mockTrashRoute = (page: Page, drive: InMemoryDrive, requests: RecordedRequests) =>
  mockRouteForMethod(page, `${BASE_API_URL}/storage/trash/add`, HTTP_METHOD.post, (route, request) => {
    const trashRequest = request.postDataJSON() as TrashRequest;
    drive.trash(trashRequest.items.map((item) => item.uuid));
    requests.trash.push(trashRequest);
    return route.fulfill({ json: {} });
  });

const mockTrashListingRoute = (page: Page, drive: InMemoryDrive) =>
  page.route(`${BASE_API_URL}/storage/trash/paginated**`, (route, request) => {
    const query = new URL(request.url()).searchParams;
    if (query.get('type') !== 'files') return route.fulfill({ json: { result: [] } });

    const offset = Number(query.get('offset') ?? 0);
    const limit = Number(query.get('limit') ?? TRASH_PAGE_DEFAULT_LIMIT);
    return route.fulfill({ json: { result: drive.trashedFilesPage(offset, limit) } });
  });

const fulfillBridgeCall = (route: Route, request: Request, bridge: InMemoryBridge, requests: RecordedRequests) => {
  const url = request.url();
  if (url.includes(START_UPLOAD_PATH)) return route.fulfill({ json: { uploads: [bridge.startUpload()] } });
  if (url.endsWith(FINISH_UPLOAD_PATH)) {
    return route.fulfill({ json: bridge.finishUpload(request.postDataJSON() as FinishUploadRequest) });
  }

  const fileId = firstCapture(BRIDGE_FILE_INFO_ID_PATTERN, url);
  requests.downloadedFileIds.push(fileId);
  return fulfillJsonIfFound(route, bridge.fileInfo(fileId));
};

const fulfillShardCall = (route: Route, request: Request, bridge: InMemoryBridge) => {
  const uuid = request.url().split('/').pop() ?? '';

  if (request.method() === HTTP_METHOD.put) {
    bridge.storeShard(uuid, request.postDataBuffer() ?? Buffer.alloc(0));
    return route.fulfill();
  }

  const shard = bridge.readShard(uuid);
  return shard ? route.fulfill({ contentType: SHARD_CONTENT_TYPE, body: shard }) : fulfillNotFound(route);
};

const mockBridgeStorageRoutes = async (page: Page, requests: RecordedRequests) => {
  const bridge = new InMemoryBridge();

  await page.route(`${BRIDGE_URL}/**buckets/**`, (route, request) =>
    fulfillBridgeCall(route, request, bridge, requests),
  );
  await page.route(`${SHARDS_URL}/**`, (route, request) => fulfillShardCall(route, request, bridge));
};

export const mockDriveRoutes = async (page: Page, options: MockedDriveOptions = {}): Promise<RecordedRequests> => {
  const drive = new InMemoryDrive(options);
  const requests: RecordedRequests = {
    fileEntries: [],
    thumbnailEntries: [],
    downloadedFileIds: [],
    trash: [],
    moves: [],
    createdFolders: [],
    replacedFileUuids: [],
    rejectedMoves: [],
  };

  await mockAppBootstrapCalls(page, options.isVersioningEnabled ?? false);
  await mockAuthRoutes(page);
  await mockFolderContentRoutes(page, drive);
  await mockCursorFolderContentRoute(page, drive);
  await mockFolderNavigationRoutes(page, drive);
  await mockFileEntryRoutes(page, drive, requests);
  await mockCreateFolderRoute(page, drive, requests);
  await mockMoveFileRoute(page, drive, requests, options.failingMoveUuids ?? []);
  await mockReplaceFileRoute(page, drive, requests);
  await mockTrashRoute(page, drive, requests);
  await mockTrashListingRoute(page, drive);
  await mockBridgeStorageRoutes(page, requests);

  return requests;
};
