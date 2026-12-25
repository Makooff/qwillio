import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import { LaunchSteps } from './MarketingSections';

vi.mock('./RevealV2', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('./TryVoiceButton', () => ({ default: ({ children }: { children: ReactNode }) => <button>{children}</button> }));
afterEach(() => {
  cleanup();
});
const wrap = (children: ReactNode) => render(<MemoryRouter>{children}</MemoryRouter>);

describe('Separate visual marketing sections', () => {
  it('presents three onboarding images independently of the configuration feature list', () => {
    const { container } = wrap(<LaunchSteps lang="fr" />);
    expect(container.querySelectorAll('[data-launch-step]')).toHaveLength(3);
    expect(container.querySelectorAll('[data-launch-step] .qms-media')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Tester un appel' }).closest('.qms-call-preview')).not.toBeNull();
    expect(container.querySelector('.qms-launch-photo')).toBeNull();
    expect(container.querySelector('.qms-media--test img')).toHaveAttribute('src', '/marketing/unique-test-blur.webp');
    expect(container.textContent).not.toMatch(/en 24|en 48|en quelques minutes/);
  });
  it('renders the section in English', () => {
    const { container } = wrap(<LaunchSteps lang="en" />);
    expect(container.querySelector('h2')).toBeInTheDocument();
    expect(container.querySelectorAll('.qms img').length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain('Établissement');
  });
});
