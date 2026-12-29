import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MutableRefObject } from 'react';
import { useDropdownPositioning } from './useDropdownPositioning';

const setRefCurrent = <T>(ref: React.RefObject<T>, value: T) => {
  (ref as MutableRefObject<T | null>).current = value;
};

describe('Version menu behavior', () => {
  it('when clicking inside the menu, then it stays open', () => {
    const { result } = renderHook(() => useDropdownPositioning());
    const dropdownElement = document.createElement('div');
    const childElement = document.createElement('span');
    dropdownElement.appendChild(childElement);
    setRefCurrent(result.current.dropdownRef, dropdownElement);

    act(() => {
      result.current.setIsOpen(true);
    });

    act(() => {
      childElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });

    expect(result.current.isOpen).toBe(true);
  });

  it('when clicking outside the menu, then it closes', () => {
    const { result } = renderHook(() => useDropdownPositioning());
    const dropdownElement = document.createElement('div');
    setRefCurrent(result.current.dropdownRef, dropdownElement);

    act(() => {
      result.current.setIsOpen(true);
    });

    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });

    expect(result.current.isOpen).toBe(false);
  });

  it('when there is space below the item, then the menu opens below', async () => {
    vi.stubGlobal('innerHeight', 500);
    const { result } = renderHook(() => useDropdownPositioning());
    const mockItem = {
      getBoundingClientRect: () => ({ bottom: 100 }) as DOMRect,
    } as unknown as HTMLElement;
    setRefCurrent(result.current.itemRef, mockItem);

    act(() => {
      result.current.setIsOpen(true);
    });

    await waitFor(() => {
      expect(result.current.dropdownPosition).toBe('below');
    });
  });

  it('when space is tight below the item, then the menu opens above', async () => {
    vi.stubGlobal('innerHeight', 150);
    const { result } = renderHook(() => useDropdownPositioning());
    const mockItem = {
      getBoundingClientRect: () => ({ bottom: 20 }) as DOMRect,
    } as unknown as HTMLElement;
    setRefCurrent(result.current.itemRef, mockItem);

    act(() => {
      result.current.setIsOpen(true);
    });

    await waitFor(() => {
      expect(result.current.dropdownPosition).toBe('above');
    });
  });
});
