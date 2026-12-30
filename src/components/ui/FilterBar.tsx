import React from 'react';

interface FilterBarProps {
  categories: string[];
  activeCategory: string;
  totalCounts: Record<string, number>;
  onSelectCategory: (cat: string) => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  categories,
  activeCategory,
  onSelectCategory,
}) => {
  const tabs = ['ALL', ...categories];

  return (
    <nav
      aria-label="Archive Categories"
      className="relative z-20 flex w-full shrink-0 items-center justify-center px-4 pb-2 pt-1"
    >
      <div className="flex max-w-full flex-wrap items-center justify-center border border-[#f0ede6]/25 bg-[#121212]/80">
        {tabs.map((tab, idx) => {
          const isActive = activeCategory === tab;
          return (
            <button
              key={`${tab}-${idx}`}
              type="button"
              onClick={() => onSelectCategory(tab)}
              className={[
                'px-3.5 py-1 text-[10px] font-medium uppercase tracking-[0.16em] transition-colors duration-150',
                idx > 0 ? 'border-l border-[#f0ede6]/20' : '',
                isActive
                  ? 'bg-[#f0ede6] font-semibold text-[#121212]'
                  : 'text-[#f0ede6]/72 hover:bg-[#f0ede6]/10 hover:text-[#f0ede6]',
              ].join(' ')}
            >
              {tab}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
