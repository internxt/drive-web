import { describe, it, expect, vi } from 'vitest';
import { audioTypes, isFileSizePreviewable } from './media.service';
import envService from './env.service';

describe('audioTypes mapping', () => {
  it('should contain correct MIME for mp3', () => {
    expect(audioTypes.mp3).toBe('audio/mpeg');
  });

  it('should contain correct MIME for flac', () => {
    expect(audioTypes.flac).toBe('audio/flac');
  });

  it('should not include unsupported extension', () => {
    expect((audioTypes as any).wma).toBeUndefined();
  });
});

describe('isFileSizePreviewable', () => {
  const limit = 512 * 1024 * 1024;
  const envLimit = 100 * 1024 * 1024;

  it('returns true for size smaller than threshold', () => {
    expect(isFileSizePreviewable(limit - 1)).toBe(true);
  });

  it('returns false for size equal to threshold', () => {
    expect(isFileSizePreviewable(limit)).toBe(false);
  });

  it('returns false for size larger than threshold', () => {
    expect(isFileSizePreviewable(limit + 1)).toBe(false);
  });

  it('returns false for empty files', () => {
    expect(isFileSizePreviewable(0)).toBe(false);
  });

  it('returns true for size smaller than env threshold', () => {
    vi.spyOn(envService, 'getVariable').mockReturnValue(String(envLimit));
    expect(isFileSizePreviewable(envLimit - 1)).toBe(true);
  });

  it('returns false for size equal to env threshold', () => {
    vi.spyOn(envService, 'getVariable').mockReturnValue(String(envLimit));
    expect(isFileSizePreviewable(envLimit)).toBe(false);
  });

  it('returns false for size larger than env threshold', () => {
    vi.spyOn(envService, 'getVariable').mockReturnValue(String(envLimit));
    expect(isFileSizePreviewable(envLimit + 1)).toBe(false);
  });

  it('returns true for size smaller than threshold when env value is invalid', () => {
    vi.spyOn(envService, 'getVariable').mockReturnValue('invalid');
    expect(isFileSizePreviewable(limit - 1)).toBe(true);
  });

  it('returns false for size equal to threshold when env value is invalid', () => {
    vi.spyOn(envService, 'getVariable').mockReturnValue('invalid');
    expect(isFileSizePreviewable(limit)).toBe(false);
  });
});
