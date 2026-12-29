import { AudioExtensions } from 'app/drive/types/file-types';
import envService from './env.service';

type AudioTypes = Record<keyof AudioExtensions, string>;

export const audioTypes: Partial<AudioTypes> = {
  aac: 'audio/aac',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  oga: 'audio/ogg',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
  weba: 'audio/webm',
};

const DEFAULT_MAX_PREVIEWABLE_FILE_SIZE_IN_BYTES = 512 * 1024 * 1024;

export function getMaxPreviewableFileSizeInBytes(): number {
  const sizeInBytes = Number(envService.getVariable('maxPreviewableFileSize'));
  const isValidSize = Number.isFinite(sizeInBytes) && sizeInBytes > 0;
  return isValidSize ? sizeInBytes : DEFAULT_MAX_PREVIEWABLE_FILE_SIZE_IN_BYTES;
}

export function isFileSizePreviewable(size: number): boolean {
  return size > 0 && size < getMaxPreviewableFileSizeInBytes();
}
