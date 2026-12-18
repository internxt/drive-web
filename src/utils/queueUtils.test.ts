import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { QueueObject } from 'async';
import { QueueUtilsService } from './queueUtils';

describe('QueueUtilsService', () => {
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;
  const service = QueueUtilsService.instance;

  const mockMemory = (usedHeap: number, heapLimit: number) => {
    vi.stubGlobal('performance', { memory: { usedJSHeapSize: usedHeap, jsHeapSizeLimit: heapLimit } });
  };

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  describe('Getting the concurrency depending on the browser performance', () => {
    it('should increase concurrency when memory < 70%, respecting max limit', () => {
      mockMemory(60, 100);
      expect(service.getConcurrencyUsingPerformance(5, 10)).toBe(6);
      expect(consoleWarnSpy).toHaveBeenCalledWith('Memory usage under 70%. Increasing queue concurrency to 6');

      consoleWarnSpy.mockClear();
      expect(service.getConcurrencyUsingPerformance(10, 10)).toBe(10);
      expect(consoleWarnSpy).not.toHaveBeenCalled();
    });

    it('should decrease concurrency when memory >= 80%, not going below 1', () => {
      mockMemory(80, 100);
      expect(service.getConcurrencyUsingPerformance(5, 10)).toBe(4);
      expect(consoleWarnSpy).toHaveBeenCalledWith('Memory usage reached 80%. Reducing folder upload concurrency.');

      consoleWarnSpy.mockClear();
      expect(service.getConcurrencyUsingPerformance(1, 10)).toBe(1);
      expect(consoleWarnSpy).not.toHaveBeenCalled();
    });

    it('should maintain concurrency when memory is between 70-80%', () => {
      mockMemory(75, 100);
      expect(service.getConcurrencyUsingPerformance(5, 10)).toBe(5);
      expect(consoleWarnSpy).not.toHaveBeenCalled();
    });

    it('should handle missing performance.memory API gracefully', () => {
      vi.stubGlobal('performance', {});

      expect(service.getConcurrencyUsingPerformance(5, 10)).toBe(5);
      expect(consoleWarnSpy).toHaveBeenCalledWith('Memory usage control is not available');
    });

    it('should handle performance API errors gracefully', () => {
      vi.spyOn(window, 'performance', 'get').mockImplementation(() => {
        throw new Error('Performance API error');
      });

      expect(service.getConcurrencyUsingPerformance(5, 10)).toBe(5);
    });
  });

  describe('Adjusting a queue concurrency in place', () => {
    const buildQueue = (concurrency: number) => ({ concurrency }) as QueueObject<unknown>;

    it('should update the queue concurrency when performance conditions call for a change', () => {
      mockMemory(60, 100);
      const targetQueue = buildQueue(5);

      service.adjustConcurrency(targetQueue, 10);

      expect(targetQueue.concurrency).toBe(6);
    });

    it('should leave the queue concurrency untouched when performance conditions do not call for a change', () => {
      mockMemory(75, 100);
      const targetQueue = buildQueue(5);

      service.adjustConcurrency(targetQueue, 10);

      expect(targetQueue.concurrency).toBe(5);
    });
  });
});
