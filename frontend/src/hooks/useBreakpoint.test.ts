import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { breakpointFor, useBreakpoint } from './useBreakpoint';

type Listener = () => void;
let width = 1440;
const listeners = new Set<Listener>();

function installMatchMedia() {
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = Number(/min-width:\s*(\d+)/.exec(query)?.[1] ?? 0);
    return {
      get matches() { return width >= min; },
      media: query,
      addEventListener: (_: string, l: Listener) => listeners.add(l),
      removeEventListener: (_: string, l: Listener) => listeners.delete(l),
    };
  });
}

afterEach(() => { vi.unstubAllGlobals(); listeners.clear(); width = 1440; });

describe('breakpointFor', () => {
  it('bascule aux seuils de Tailwind', () => {
    expect(breakpointFor(390)).toBe('mobile');
    expect(breakpointFor(767)).toBe('mobile');
    expect(breakpointFor(768)).toBe('tablet');
    expect(breakpointFor(1023)).toBe('tablet');
    expect(breakpointFor(1024)).toBe('desktop');
  });
});

describe('useBreakpoint', () => {
  it('suit la largeur en direct', () => {
    installMatchMedia();
    width = 390;
    const { result } = renderHook(() => useBreakpoint());
    expect(result.current.bp).toBe('mobile');
    expect(result.current.isMobile).toBe(true);
    act(() => { width = 1440; listeners.forEach(l => l()); });
    expect(result.current.bp).toBe('desktop');
    expect(result.current.isDesktop).toBe(true);
  });

  it('retombe sur le poste sans matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useBreakpoint());
    expect(result.current.bp).toBe('desktop');
  });
});
