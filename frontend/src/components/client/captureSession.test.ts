import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import VapiLiveCall from './VapiLiveCall';

vi.mock('../../services/api', () => ({ default: { get: vi.fn(() => new Promise(() => {})), post: vi.fn() } }));
vi.mock('./CoreLiveCall', () => ({ loadCoreSdk: vi.fn(async () => ({})), CoreLiveCallTransport: class { on() {} start() {} stop() {} } }));
afterEach(() => { cleanup(); delete (navigator as any).audioSession; });

/* iPhone, 20/12/2026 : un aperçu de voix pose « playback », puis la démo
   demande le micro et Safari répond « AudioSession category is not compatible
   with audio capture ». La session doit valoir « auto » AU MOMENT de la demande. */
describe('session audio iOS avant le micro', () => {
  it('quitte « playback » avant getUserMedia', () => {
    const session = { type: 'playback' };
    Object.defineProperty(navigator, 'audioSession', { configurable: true, value: session });
    let typeAtCapture = '';
    const getUserMedia = vi.fn(() => { typeAtCapture = session.type; return new Promise(() => {}); });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    render(createElement(VapiLiveCall));
    fireEvent.click(screen.getByRole('button'));
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(typeAtCapture).toBe('auto');
  });
});
