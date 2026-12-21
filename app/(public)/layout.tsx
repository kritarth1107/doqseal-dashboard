import type { ReactNode } from "react";

/** Minimal shell for public collect + legal pages (no dashboard sidebar). */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-100 dark:bg-[#0b1220] text-slate-900 dark:text-slate-100 antialiased">
      {children}
    </div>
  );
}
