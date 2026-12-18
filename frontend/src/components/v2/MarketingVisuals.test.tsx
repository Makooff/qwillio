import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HospitalityBackdrop, { CLIPS, isLeanConnection } from './HospitalityBackdrop';
import CircularReceptionists from './CircularReceptionists';
import { useLang } from '../../stores/langStore';

const preview = vi.hoisted(() => ({ toggle: vi.fn(), stop: vi.fn(), prefetch: vi.fn() }));
vi.mock('../client/useVoicePreview', () => ({ useVoicePreview: () => ({ playing: null, notice: null, line: null, ...preview }) }));
function matchMedia(reduced: boolean, wide = true) {
  vi.stubGlobal('matchMedia', vi.fn((q: string) => ({
    matches: q.includes('min-width') ? wide : reduced, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })));
}
beforeEach(() => { useLang.setState({ lang: 'fr' }); matchMedia(false); vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Marketing hospitality footage', () => {
  it('rotates every licensed trade clip, not only food and hair, and keeps a still fallback', () => {
    expect(CLIPS.map((c) => c.src)).toEqual([
      '/marketing/service-cafe.mp4',
      '/marketing/sector-dentist.mp4',
      '/marketing/sector-salon.mp4',
      '/marketing/sector-garage.mp4',
      '/marketing/sector-bakery.mp4',
      '/marketing/sector-clinic.mp4',
    ]);
    const { container } = render(<HospitalityBackdrop dark />);
    const video = () => container.querySelector('video')!;
    expect(video().muted).toBe(true);
    expect(video().loop).toBe(false);
    expect(video().getAttribute('playsinline')).not.toBeNull();
    for (let i = 0; i <= CLIPS.length; i += 1) {
      const clip = CLIPS[i % CLIPS.length];
      expect(video().querySelector('source')?.getAttribute('src')).toBe(clip.src);
      expect(container.querySelector('img')?.getAttribute('src')).toBe(clip.poster);
      fireEvent.ended(video());
    }
  });
  it('serves the 1080p clips on a wide screen and the lighter 720p on a phone', () => {
    const wide = render(<HospitalityBackdrop />);
    expect(wide.container.querySelector('video source')?.getAttribute('src')).toBe('/marketing/service-cafe.mp4');
    cleanup();
    matchMedia(false, false);
    const { container } = render(<HospitalityBackdrop />);
    expect(container.querySelector('video source')?.getAttribute('src')).toBe('/marketing/service-cafe-720.mp4');
    for (const clip of CLIPS) expect(clip.src720).toBe(clip.src.replace('.mp4', '-720.mp4'));
  });
  it('mounts only the active clip source and skips to the next clip on error', () => {
    const { container } = render(<HospitalityBackdrop />);
    const sources = container.querySelectorAll('video source');
    expect(sources).toHaveLength(1);
    fireEvent.error(container.querySelector('video')!);
    expect(container.querySelector('video source')?.getAttribute('src')).toBe(CLIPS[1].src);
  });
  it('stops after bounded errors and falls back to the poster only', () => {
    const { container } = render(<HospitalityBackdrop />);
    for (let i = 0; i < CLIPS.length + 1; i += 1) fireEvent.error(container.querySelector('video')!);
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('img')?.getAttribute('src')).toBe(CLIPS[(CLIPS.length + 1) % CLIPS.length].poster);
  });
  it('does not mount autoplay video for reduced-motion users', () => {
    matchMedia(true);
    const { container } = render(<HospitalityBackdrop />);
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('img')).not.toBeNull();
  });
  it('serves the LCP poster at a phone-sized width and never downloads it twice', () => {
    const { container } = render(<HospitalityBackdrop />);
    const img = container.querySelector('img')!;
    expect(img.getAttribute('srcset')).toContain('/marketing/service-cafe-1280.webp 1280w');
    expect(img.getAttribute('sizes')).toBe('100vw');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    expect(container.querySelector('video')?.getAttribute('poster')).toBeNull();
  });
  it('keeps the multi-megabyte clips off slow or data-saving connections', () => {
    const nav = navigator as Navigator & { connection?: unknown };
    const original = nav.connection;
    try {
      Object.defineProperty(nav, 'connection', { value: { effectiveType: '3g' }, configurable: true });
      expect(isLeanConnection()).toBe(true);
      const { container } = render(<HospitalityBackdrop />);
      expect(container.querySelector('video')).toBeNull();
      expect(container.querySelector('img')).not.toBeNull();
      Object.defineProperty(nav, 'connection', { value: { effectiveType: '4g', saveData: true }, configurable: true });
      expect(isLeanConnection()).toBe(true);
      Object.defineProperty(nav, 'connection', { value: { effectiveType: '4g' }, configurable: true });
      expect(isLeanConnection()).toBe(false);
    } finally {
      Object.defineProperty(nav, 'connection', { value: original, configurable: true });
    }
  });
  it('plays background clips without visible playback buttons or native controls', () => {
    const { container } = render(<HospitalityBackdrop />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('video')?.controls).toBe(false);
    expect(container.querySelector('video')?.autoplay).toBe(true);
    fireEvent.ended(container.querySelector('video')!);
    expect(container.querySelector('video source')?.getAttribute('src')).toBe(CLIPS[1].src);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Original voice carousel previews', () => {
  it('keeps all ten voices and uses their existing preview endpoint', () => {
    matchMedia(true);
    const { container } = render(<CircularReceptionists lang="fr" />);
    const choices = screen.getAllByRole('tab');
    expect(choices).toHaveLength(10);
    expect(container.querySelectorAll('img')).toHaveLength(10);
    fireEvent.click(screen.getByRole('tab', { name: /^Lucas,/ }));
    expect(preview.prefetch).toHaveBeenLastCalledWith('/public/characters/lucas/preview?lang=fr&v=2');
    fireEvent.click(screen.getByRole('button', { name: 'Écouter un aperçu de la voix de Lucas' }));
    expect(preview.toggle).toHaveBeenCalledWith('lucas', '/public/characters/lucas/preview?lang=fr&v=2', undefined);
  });
  it('uses English previews when English is selected', () => {
    matchMedia(true);
    render(<CircularReceptionists lang="en" />);
    fireEvent.click(screen.getByRole('tab', { name: /^Marie,/ }));
    expect(preview.prefetch).toHaveBeenLastCalledWith('/public/characters/marie/preview?lang=en&v=2');
    fireEvent.click(screen.getByRole('button', { name: 'Hear a voice preview for Marie' }));
    expect(preview.toggle).toHaveBeenCalledWith('marie', '/public/characters/marie/preview?lang=en&v=2', expect.any(String));
  });
});
