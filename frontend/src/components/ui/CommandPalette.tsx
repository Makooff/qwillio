import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, LayoutDashboard, Users, Settings, Bot, Zap, FileText, ListChecks, FlaskConical, PhoneForwarded } from '../icons';

/* Les pages qui EXISTENT, avec le nom du menu. La palette envoyait vers
   « Prospecting », « System », « Monitor », « Logs »…, sept entrées qui
   n'étaient plus que des redirections vers une autre page, en anglais. */
const COMMANDS = [
  { label: 'Dashboard', path: '/admin', icon: LayoutDashboard, shortcut: 'G O' },
  { label: 'Leads (recherche de prospects)', path: '/admin/leads', icon: Zap, shortcut: 'G L' },
  { label: 'À appeler', path: '/admin/call-list', icon: ListChecks },
  { label: 'Clients', path: '/admin/clients', icon: Users, shortcut: 'G C' },
  { label: 'Facturation', path: '/admin/billing', icon: FileText },
  { label: "Banc d'essai", path: '/admin/lab', icon: FlaskConical, shortcut: 'G E' },
  { label: 'Lignes entrantes', path: '/admin/lignes', icon: PhoneForwarded },
  { label: 'Agents', path: '/admin/agents', icon: Bot, shortcut: 'G P' },
  { label: 'Paramètres', path: '/admin/settings', icon: Settings, shortcut: 'G B' },
];

export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const filtered = COMMANDS.filter(c => c.label.toLowerCase().includes(query.toLowerCase()));

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => { setSelectedIndex(0); }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedIndex(i => Math.min(i + 1, filtered.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelectedIndex(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && filtered[selectedIndex]) { navigate(filtered[selectedIndex].path); onClose(); }
    else if (e.key === 'Escape') onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[20vh]" onClick={onClose}>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative w-full max-w-lg bg-portal-panel border border-portal-line rounded-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-4 py-3 border-b border-portal-line">
          <Search className="w-5 h-5 text-portal-ter" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Aller à une page…"
            aria-label="Aller à une page"
            className="flex-1 bg-transparent text-portal-ink text-[13px] outline-none placeholder:text-portal-ter"
          />
          <button onClick={onClose} className="text-portal-ter hover:text-white"><X className="w-4 h-4" /></button>
        </div>
        <div className="max-h-72 overflow-y-auto py-2">
          {filtered.length === 0 && <div className="px-4 py-6 text-center text-[13px] text-portal-ter">Aucune page ne correspond</div>}
          {filtered.map((cmd, i) => {
            const Icon = cmd.icon;
            return (
              <button
                key={cmd.path}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-[13px] transition-colors ${i === selectedIndex ? 'bg-portal-field text-white' : 'text-portal-sec hover:bg-white/5'}`}
                onClick={() => { navigate(cmd.path); onClose(); }}
                onMouseEnter={() => setSelectedIndex(i)}
              >
                <Icon className="w-4 h-4 text-portal-ter" />
                <span className="flex-1 text-left">{cmd.label}</span>
                {cmd.shortcut && <span className="text-xs text-portal-ter tabular-nums">{cmd.shortcut}</span>}
              </button>
            );
          })}
        </div>
        <div className="px-4 py-2 border-t border-portal-line flex items-center gap-4 text-xs text-portal-ter">
          <span>↑↓ choisir</span><span>↵ ouvrir</span><span>échap fermer</span>
        </div>
      </div>
    </div>
  );
}
