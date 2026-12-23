import { ChevronLeft, ChevronRight } from '../icons';
import { usePortalT } from '../../locales/portal';

interface PaginationProps {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
  label?: string;
}

export default function Pagination({ page, totalPages, total, onPageChange, label = 'items' }: PaginationProps) {
  const { t } = usePortalT();
  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-between pt-4 border-t border-portal-line">
      <p className="text-xs text-portal-ter">
        {total} {label}
      </p>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(page - 1)}
          aria-label={t('ui.prevPage')}
          disabled={page <= 1}
          className="w-8 h-8 flex items-center justify-center rounded-full text-portal-ter hover:bg-portal-raise disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft size={16} />
        </button>
        {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
          let pageNum: number;
          if (totalPages <= 5) {
            pageNum = i + 1;
          } else if (page <= 3) {
            pageNum = i + 1;
          } else if (page >= totalPages - 2) {
            pageNum = totalPages - 4 + i;
          } else {
            pageNum = page - 2 + i;
          }
          return (
            <button
              key={pageNum}
              onClick={() => onPageChange(pageNum)}
              className={`w-8 h-8 flex items-center justify-center rounded-full text-[13px] font-medium transition-colors ${
                pageNum === page
                  ? 'bg-portal-ink text-portal-bg'
                  : 'text-portal-ter hover:bg-portal-raise'
              }`}
            >
              {pageNum}
            </button>
          );
        })}
        <button
          onClick={() => onPageChange(page + 1)}
          aria-label={t('ui.nextPage')}
          disabled={page >= totalPages}
          className="w-8 h-8 flex items-center justify-center rounded-full text-portal-ter hover:bg-portal-raise disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
