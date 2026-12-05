'use client';

import Link from 'next/link';
import React from 'react';

export function BrandLogo({
  href = '/',
  size = 'md',
  subtitle
}: {
  href?: string;
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
}) {
  const iconDim = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const textCls =
    size === 'sm'
      ? 'text-base tracking-[0.14em]'
      : size === 'lg'
        ? 'text-2xl tracking-[0.18em]'
        : 'text-lg tracking-[0.16em]';

  return (
    <Link href={href} className="group inline-flex items-center gap-2.5 focus:outline-none">
      <span
        className={`relative flex ${iconDim} shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] via-[#0EA5E9] to-[#0D9488] shadow-md shadow-blue-500/20 transition-transform duration-200 group-hover:scale-105`}
      >
        <svg viewBox="0 0 32 32" fill="none" className="h-5 w-5 text-white" aria-hidden="true">
          <path
            d="M13 6.5C13 5.67 13.67 5 14.5 5H17.5C18.33 5 19 5.67 19 6.5V13H25.5C26.33 13 27 13.67 27 14.5V17.5C27 18.33 26.33 19 25.5 19H19V25.5C19 26.33 18.33 27 17.5 27H14.5C13.67 27 13 26.33 13 25.5V19H6.5C5.67 19 5 18.33 5 17.5V14.5C5 13.67 5.67 13 6.5 13H13V6.5Z"
            fill="currentColor"
            fillOpacity="0.24"
          />
          <path
            d="M4.5 16.5H10.5L13 11L16.2 21.5L19.4 13.5L21.5 16.5H27.5"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className={`font-orbitron font-bold text-[#0F172A] ${textCls}`}>
          MEDI<span className="text-[#2563EB]">CORE</span>
        </span>
        {subtitle && (
          <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.14em] text-[#64748B]">
            {subtitle}
          </span>
        )}
      </span>
    </Link>
  );
}
