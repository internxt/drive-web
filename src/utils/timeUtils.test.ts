import { afterEach, describe, expect, it, vi } from 'vitest';
import { wait } from './timeUtils';

describe('timeUtils', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits the especified ms', async () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    wait(800).then(onDone);

    await vi.advanceTimersByTimeAsync(799);
    expect(onDone).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(onDone).toHaveBeenCalled();
  });

  it('not waits if the especified ms is wrong', async () => {
    const before = new Date().getTime();
    await wait(-100);
    await wait(NaN);
    const after = new Date().getTime();

    expect(after - before).toBeLessThanOrEqual(100);
  });
});
