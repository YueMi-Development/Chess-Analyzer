import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faChevronDown } from '@fortawesome/free-solid-svg-icons';

export interface DropdownOption<T extends string | number> {
  value: T;
  label: string;
  description?: string;
  badge?: string;
  disabled?: boolean;
}

interface SelectDropdownProps<T extends string | number> {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  prefix?: string;
  align?: 'left' | 'right';
  minMenuWidth?: string;
  title?: string;
}

export function SelectDropdown<T extends string | number>({
  value,
  options,
  onChange,
  disabled = false,
  prefix,
  align = 'right',
  minMenuWidth = 'w-44',
  title,
}: SelectDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        title={title}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
          open
            ? 'border-emerald-500/60 bg-zinc-800 text-zinc-100 ring-1 ring-emerald-500/30'
            : 'border-zinc-700/90 bg-zinc-900/90 text-zinc-200 hover:border-zinc-600 hover:bg-zinc-800'
        } disabled:cursor-not-allowed disabled:opacity-50`}
      >
        {prefix && <span className="text-zinc-400">{prefix}</span>}
        <span className="truncate max-w-[130px]">{selected?.label}</span>
        {selected?.badge && (
          <span className="hidden sm:inline rounded bg-zinc-800 px-1 py-0.2 text-[10px] text-zinc-400">
            {selected.badge}
          </span>
        )}
        <FontAwesomeIcon
          icon={faChevronDown}
          className={`h-2.5 w-2.5 text-zinc-400 transition-transform duration-150 ${
            open ? 'rotate-180 text-emerald-400' : ''
          }`}
        />
      </button>

      {open && (
        <div
          className={`absolute z-50 mt-1.5 ${minMenuWidth} ${
            align === 'right' ? 'right-0' : 'left-0'
          } overflow-hidden rounded-xl border border-zinc-700/80 bg-[#1b1d24]/95 p-1 shadow-2xl backdrop-blur-md`}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                disabled={opt.disabled}
                onClick={() => {
                  if (opt.disabled) return;
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                  isSelected
                    ? 'bg-emerald-600/20 text-emerald-300'
                    : 'text-zinc-200 hover:bg-zinc-800/90'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{opt.label}</span>
                    {opt.badge && (
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-400">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  {opt.description && (
                    <p className="mt-0.5 text-[10px] leading-snug text-zinc-400">
                      {opt.description}
                    </p>
                  )}
                </div>
                <span className="mt-0.5 w-3.5 shrink-0 text-right">
                  {isSelected && (
                    <FontAwesomeIcon
                      icon={faCheck}
                      className="h-3 w-3 text-emerald-400"
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
