/* Couvertures du blog: un dessin par sujet, dans les quatre fonds du site.
   Décoratif (aria-hidden): le titre de l'article dit déjà tout. */

export type CoverTone = 'brand' | 'indigo' | 'violet' | 'band';

const TONES: Record<CoverTone, { bg: string; main: string; soft: string; paper: string; line: string }> = {
  brand: { bg: 'var(--q2-deep)', main: '#ffffff', soft: '#9d82ff', paper: '#5f36e6', line: '#cdbfff' },
  indigo: { bg: 'var(--q2-tint-indigo)', main: 'var(--q2-indigo)', soft: 'var(--q2-lift)', paper: 'rgb(var(--q2-canvas))', line: 'rgb(var(--q2-plate))' },
  violet: { bg: 'var(--q2-tint-violet)', main: 'var(--q2-violet)', soft: 'var(--q2-indigo)', paper: 'rgb(var(--q2-canvas))', line: 'rgb(var(--q2-plate))' },
  band: { bg: 'rgb(var(--q2-band))', main: 'var(--q2-indigo)', soft: 'var(--q2-violet)', paper: 'rgb(var(--q2-canvas))', line: 'rgb(var(--q2-plate))' },
};

const COVERS: Record<string, { tone: CoverTone; art: 'bars' | 'pipe' | 'missed' | 'voice' | 'shield' | 'agenda' | 'balance' }> = {
  'dental-offices-ai-no-shows': { tone: 'brand', art: 'agenda' },
  'ai-vs-human-receptionist-cost': { tone: 'violet', art: 'balance' },
  'receptionniste-ia-vs-repondeur': { tone: 'indigo', art: 'voice' },
  'rgpd-enregistrement-appels-belgique': { tone: 'indigo', art: 'shield' },
  'cout-secretaire-belgique-2026': { tone: 'violet', art: 'bars' },
  'ai-receptionist-plumber-2026': { tone: 'indigo', art: 'pipe' },
  'hidden-cost-missed-calls': { tone: 'violet', art: 'missed' },
};

const HANDSET = 'M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.6 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.6 3.6a1 1 0 0 1-.25 1z';

export default function BlogCover({ slug, className = '' }: { slug: string; className?: string }) {
  const { tone, art } = COVERS[slug] ?? { tone: 'band', art: 'voice' };
  const c = TONES[tone];
  return (
    <div className={`overflow-hidden ${className}`} style={{ background: c.bg }} aria-hidden="true">
      <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid meet" className="block h-full w-full" focusable="false">
        {art === 'agenda' && (
          <>
            <rect x="92" y="34" width="216" height="172" rx="22" fill={c.paper} />
            <rect x="92" y="34" width="216" height="40" rx="22" fill={c.soft} />
            {[0, 1, 2].map((row) =>
              [0, 1, 2, 3].map((col) => {
                const on = row === 1 && col === 2;
                return <rect key={`${row}${col}`} x={110 + col * 46} y={88 + row * 37} width="36" height="28" rx="9" fill={on ? c.main : c.line} opacity={on ? 1 : 0.35} />;
              }),
            )}
            <path d="m212 139 6 6 11-12" fill="none" stroke="#7349fe" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {art === 'balance' && (
          <>
            <rect x="196" y="52" width="8" height="142" rx="4" fill={c.soft} />
            <rect x="152" y="190" width="96" height="12" rx="6" fill={c.soft} />
            <path d="M104 92 296 60" stroke={c.soft} strokeWidth="8" strokeLinecap="round" />
            <path d="M104 92v26M296 60v26" stroke={c.soft} strokeWidth="4" />
            <circle cx="104" cy="144" r="34" fill={c.main} />
            <circle cx="104" cy="134" r="9" fill="#fff" />
            <path d="M87 161a17 14 0 0 1 34 0z" fill="#fff" />
            <circle cx="296" cy="112" r="34" fill={c.paper} />
            {[14, 28, 20, 10].map((h, i) => (
              <rect key={i} x={279 + i * 10} y={112 - h / 2} width="5" height={h} rx="2.5" fill={c.soft} />
            ))}
          </>
        )}
        {art === 'bars' && (
          <>
            {[52, 84, 118, 156].map((h, i) => (
              <rect key={h} x={92 + i * 56} y={200 - h} width="40" height={h} rx="12" fill={i === 3 ? c.main : i === 2 ? c.soft : c.paper} />
            ))}
            <rect x="80" y="206" width="240" height="3" rx="1.5" fill={c.line} />
          </>
        )}
        {art === 'pipe' && (
          <>
            <path d="M0 78h96a34 34 0 0 1 34 34v16a34 34 0 0 0 34 34h236" fill="none" stroke={c.paper} strokeWidth="44" />
            <path d="M0 78h96a34 34 0 0 1 34 34v16a34 34 0 0 0 34 34h236" fill="none" stroke={c.soft} strokeWidth="10" strokeLinecap="round" />
            <rect x="196" y="132" width="26" height="60" rx="8" fill={c.main} />
            <circle cx="290" cy="82" r="44" fill={c.main} />
            <path d={HANDSET} transform="translate(269 61) scale(1.75)" fill="#fff" />
          </>
        )}
        {art === 'missed' && (
          <>
            {[0, 1, 2].map((i) => (
              <g key={i} transform={`translate(${86 + i * 14} ${42 + i * 54})`}>
                <rect width="200" height="44" rx="14" fill={c.paper} />
                <circle cx="24" cy="22" r="12" fill={i === 1 ? c.soft : c.main} />
                <rect x="46" y="13" width={[92, 74, 104][i]} height="7" rx="3.5" fill={c.main} opacity=".55" />
                <rect x="46" y="26" width={[56, 64, 48][i]} height="6" rx="3" fill={c.line} />
                <path d="m172 17 10 10m0-10-10 10" stroke="#EF4444" strokeWidth="3" strokeLinecap="round" />
              </g>
            ))}
          </>
        )}
        {art === 'voice' && (
          <>
            <path d="M70 48h180a22 22 0 0 1 22 22v44a22 22 0 0 1-22 22H104l-24 22v-22H70a22 22 0 0 1-22-22V70a22 22 0 0 1 22-22z" fill={c.paper} />
            {[16, 34, 58, 40, 66, 30, 50, 22, 38, 14].map((h, i) => (
              <rect key={i} x={76 + i * 17} y={92 - h / 2} width="8" height={h} rx="4" fill={c.main} />
            ))}
            <rect x="210" y="146" width="144" height="54" rx="22" fill={c.main} />
            {[0, 1, 2].map((i) => (
              <circle key={i} cx={262 + i * 20} cy="173" r="5.5" fill={tone === 'brand' ? '#7349fe' : '#fff'} />
            ))}
          </>
        )}
        {art === 'shield' && (
          <>
            <circle cx="200" cy="120" r="100" fill={c.soft} opacity=".28" />
            <path d="M200 38l66 24v52c0 42-27 74-66 88-39-14-66-46-66-88V62z" fill={c.main} />
            <path d="m172 118 20 20 38-40" fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="282" y="150" width="74" height="34" rx="17" fill={c.paper} />
            <circle cx="302" cy="167" r="6" fill="#EF4444" />
            <rect x="316" y="163" width="26" height="8" rx="4" fill={c.line} />
          </>
        )}
      </svg>
    </div>
  );
}
