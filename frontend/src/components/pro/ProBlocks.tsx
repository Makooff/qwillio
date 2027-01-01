import { Link } from 'react-router-dom';
import { ChevronRight } from '../icons';
import { pro, proShadow } from '../../styles/pro-theme';

/**
 * Reusable Dark Luxury AI building blocks shared by every dashboard
 * page (admin + client). Linear × Raycast × Vercel dark direction.
 */

type CardSize = 'sm' | 'md' | 'lg';

const cardRadius: Record<CardSize, number> = {
  sm: 16,
  md: 16,
  lg: 16,
};

export function Card({
  children, className = '', glow, size = 'md',
}: {
  children: React.ReactNode;
  className?: string;
  glow?: boolean;
  size?: CardSize;
}) {
  return (
    <div
      className={`pro-card border ${className}`}
      style={{
        background: pro.panel,
        borderColor: pro.border,
        borderRadius: cardRadius[size],
        boxShadow: glow ? proShadow.glow : proShadow.card,
        transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
      }}
    >
      {children}
    </div>
  );
}

export function SectionHead({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-3 px-1">
      <h2 className="text-[12px] font-medium" style={{ color: pro.textSec }}>
        {title}
      </h2>
      {action}
    </div>
  );
}

export function PageHeader({
  title, subtitle, right, badge,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  badge?: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <div className="flex items-center gap-2">
          {badge && (
            <Pill color="accent">{badge}</Pill>
          )}
          <h1
            style={{
              fontSize: 22,
              fontWeight: 500,
              letterSpacing: '-0.02em',
              lineHeight: 1.2,
              color: pro.text,
            }}
          >
            {title}
          </h1>
        </div>
        {subtitle && (
          <p className="text-[12.5px] mt-0.5" style={{ color: pro.textSec }}>{subtitle}</p>
        )}
      </div>
      {right && <div className="flex items-center gap-2 flex-shrink-0">{right}</div>}
    </div>
  );
}

export function Stat({
  label, value, hint, icon: Icon, to,
  trend, accent,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
  to?: string;
  trend?: { value: number; dir: 'up' | 'down' };
  accent?: boolean;
}) {
  const trendBg = trend
    ? trend.dir === 'up'
      ? 'rgba(34,197,94,0.12)'
      : 'rgba(239,68,68,0.12)'
    : undefined;
  const trendColor = trend
    ? trend.dir === 'up' ? pro.ok : pro.bad
    : undefined;

  const inner = (
    <Card
      glow={accent}
      className={to ? 'hover:border-portal-line-strong transition-colors' : ''}
    >
      <div className="p-4" style={{ position: 'relative', overflow: 'hidden' }}>
        {/* Trend chip */}
        {trend && (
          <div
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 2,
              fontSize: 10,
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: 999,
              background: trendBg,
              color: trendColor,
            }}
          >
            {trend.dir === 'up' ? '↑' : '↓'}
            {Math.abs(trend.value)}%
          </div>
        )}

        {/* Icon badge */}
        {Icon && (
          <div
            className="mb-3"
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: 'rgba(255,255,255,0.05)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon size={14} style={{ color: pro.accent }} />
          </div>
        )}

        {/* Label */}
        <p
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: pro.textSec,
            marginBottom: 6,
          }}
        >
          {label}
        </p>

        {/* Value — solid color, no gradient */}
        <p
          className="stat-num"
          style={{
            fontSize: 28,
            fontWeight: 500,
            letterSpacing: '-0.025em',
            lineHeight: 1,
            color: pro.text,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {value}
        </p>

        {hint && (
          <p className="text-[12px] mt-1.5" style={{ color: pro.textTer }}>{hint}</p>
        )}
      </div>
    </Card>
  );

  return to ? <Link to={to} className="block">{inner}</Link> : inner;
}

export function Row({
  icon: Icon, label, hint, badge, onClick, to, danger,
}: {
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>;
  label: string;
  hint?: string;
  badge?: React.ReactNode;
  onClick?: () => void;
  to?: string;
  danger?: boolean;
}) {
  const inner = (
    <div
      className={`flex items-center gap-3.5 px-4 h-[58px] group transition-colors ${danger ? 'hover:bg-red-500/[0.05]' : 'hover:bg-portal-card'}`}
      style={{ position: 'relative' }}
    >
      <div
        className="w-8 h-8 flex items-center justify-center flex-shrink-0"
        style={{
          borderRadius: 8,
          background: danger ? 'rgba(239,68,68,0.08)' : 'rgba(255,255,255,0.05)',
        }}
      >
        <Icon size={14} style={{ color: danger ? pro.bad : pro.text }} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium truncate" style={{ color: danger ? pro.bad : pro.text }}>{label}</p>
        {hint && <p className="text-[12px] truncate" style={{ color: pro.textTer }}>{hint}</p>}
      </div>
      {badge}
      {(onClick || to) && <ChevronRight size={14} style={{ color: pro.textTer }} />}
    </div>
  );

  if (to) return <Link to={to} className="block">{inner}</Link>;
  return <button type="button" onClick={onClick} className="w-full text-left cursor-pointer">{inner}</button>;
}

export function IconBtn({
  onClick, title, children, active,
}: {
  onClick?: () => void;
  title?: string;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="p-2 rounded-full hover:bg-portal-field transition-colors cursor-pointer"
      style={{ color: active ? pro.text : pro.textSec }}
    >
      {children}
    </button>
  );
}

export function PrimaryBtn({
  onClick, disabled, children, size = 'md',
}: {
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  size?: 'sm' | 'md';
}) {
  const h = size === 'sm' ? 'h-8 text-[12px]' : 'h-9 text-[12.5px]';
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-2 px-4 ${h} font-medium rounded-full disabled:opacity-40 cursor-pointer`}
      style={{
        background: pro.accentGrad,
        color: '#0A0A0A',
        boxShadow: proShadow.btn,
        transition: 'filter 0.15s ease',
      }}
      onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.filter = 'brightness(1.08)'; }}
      onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.filter = ''; }}
    >
      {children}
    </button>
  );
}

export function GhostBtn({
  onClick, disabled, children, size = 'md',
}: {
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  size?: 'sm' | 'md';
}) {
  const h = size === 'sm' ? 'h-8 text-[12px]' : 'h-9 text-[12.5px]';
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-2 px-4 ${h} font-medium rounded-full transition-colors disabled:opacity-40 hover:bg-portal-raise cursor-pointer`}
      style={{
        background: 'transparent',
        color: pro.text,
        border: `1px solid ${pro.border}`,
      }}
    >
      {children}
    </button>
  );
}

export function Pill({ color = 'neutral', children }: {
  color?: 'neutral' | 'ok' | 'warn' | 'bad' | 'info' | 'accent';
  children: React.ReactNode;
}) {
  const map: Record<string, { bg: string; fg: string }> = {
    neutral: { bg: 'rgba(255,255,255,0.05)', fg: pro.textSec },
    ok:      { bg: `${pro.ok}1a`,            fg: pro.ok },
    warn:    { bg: `${pro.warn}1a`,          fg: pro.warn },
    bad:     { bg: `${pro.bad}1a`,           fg: pro.bad },
    info:    { bg: `${pro.info}1a`,          fg: pro.info },
    accent:  { bg: pro.accentDim,            fg: pro.accentHi },
  };
  const m = map[color];
  return (
    <span
      className="text-[12px] font-medium px-2.5 py-1 rounded-full"
      style={{ background: m.bg, color: m.fg }}
    >
      {children}
    </span>
  );
}

/** Un choix parmi plusieurs : plein quand il est pris. 40 px au doigt, 32 px à la souris. */
export function ChoicePill({ active, onClick, disabled, children }: {
  active: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className="h-10 sm:h-8 px-3.5 rounded-full text-[12.5px] whitespace-nowrap transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] disabled:opacity-50"
      style={{
        background: active ? pro.text : 'rgba(255,255,255,0.04)',
        color: active ? pro.bg : pro.textSec,
        border: `1px solid ${active ? pro.text : pro.border}`,
      }}
    >
      {children}
    </button>
  );
}

/**
 * Une ligne de classement : le libellé et le chiffre sur une ligne, le trait
 * dessous. Empilés plutôt que côte à côte : à 390 px, trois colonnes écrasaient
 * le libellé et ne laissaient au trait que quelques pixels.
 */
export function BarLine({ label, value, max, right }: { label: string; value: number; max: number; right: string }) {
  const width = max > 0 && value > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[12.5px] truncate" style={{ color: pro.textSec }}>{label}</span>
        <span className="text-[12px] tabular-nums whitespace-nowrap" style={{ color: pro.text }}>{right}</span>
      </div>
      <div className="h-1.5 mt-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
        <div className="h-full rounded-full" style={{ width: `${width}%`, background: pro.accentHi }} />
      </div>
    </div>
  );
}
