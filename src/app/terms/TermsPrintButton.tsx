'use client';

import React from 'react';
import { Printer } from 'lucide-react';

export default function TermsPrintButton() {
  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <button
      type="button"
      onClick={handlePrint}
      data-testid="terms-print-btn"
      className="inline-flex items-center gap-2 text-xs font-semibold text-slate-950 bg-[#10B981] hover:bg-emerald-400 px-4 py-2 rounded-lg shadow-xs transition-colors cursor-pointer"
    >
      <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
      <span>Print / Save PDF</span>
    </button>
  );
}
