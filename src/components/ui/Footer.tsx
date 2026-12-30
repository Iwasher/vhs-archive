import React from 'react';

interface FooterProps {
  leftText: string;
  rightText: string;
  countLabel: string;
}

export const Footer: React.FC<FooterProps> = ({ leftText, rightText, countLabel }) => {
  return (
    <footer className="relative z-20 flex h-8 w-full shrink-0 items-center justify-between px-6 text-[9px] uppercase tracking-[0.22em] text-[#9b968c]/70 sm:px-8">
      <span className="truncate">{leftText}</span>
      <span className="hidden font-mono sm:inline">{countLabel}</span>
      <span className="hidden truncate sm:inline">{rightText}</span>
    </footer>
  );
};
