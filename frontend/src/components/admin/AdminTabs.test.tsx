import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import TabLogs from './TabLogs';

// Rendered inactive so the data-fetch effects short-circuit (no API needed).
// Verifies the extracted tab components mount and render their static shell.
afterEach(cleanup);

describe('TabLogs', () => {
  it('renders the empty state when inactive', () => {
    const { container } = render(<TabLogs active={false} />);
    expect(container.textContent).toContain('Logs');
    expect(container.textContent).toContain('Aucun log');
  });
});
