import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import TodayPanel, { todayItems } from './TodayPanel';

afterEach(cleanup);

describe('À faire aujourd’hui', () => {
  it('met les paiements en échec avant les rappels, et chaque ligne mène où on la règle', () => {
    const items = todayItems({
      rappelsDus: [{ prospectId: 'p1', commerce: 'Cabinet Dupont' }],
      paiementsEnEchec: [{ clientId: 'c1', commerce: 'Fiduciaire X' }],
      essaisQuiFinissent: [{ clientId: 'c2', commerce: 'Garage Leroy' }],
    });
    expect(items.map(i => i.key)).toEqual(['pay', 'callbacks', 'trials']);
    expect(items[1].to).toBe('/admin/call-list');
    expect(items[2].label).toBe('1 essai qui finit');
  });

  it('ne montre pas une ligne vide, et dit quand rien n’est urgent', () => {
    expect(todayItems({ rappelsDus: [], lignesAReparer: 0 })).toEqual([]);
    render(<MemoryRouter><TodayPanel briefing={{}} loading={false} /></MemoryRouter>);
    expect(screen.getByText(/Rien d’urgent/)).toBeInTheDocument();
  });

  it('résume les noms au-delà de trois', () => {
    const items = todayItems({ clientsSansAppel7j: ['A', 'B', 'C', 'D', 'E'].map(c => ({ clientId: c, commerce: c })) });
    expect(items[0].detail).toBe('A, B, C et 2 autres');
  });
});
