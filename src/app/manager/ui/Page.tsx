import type { ReactNode } from "react";

/**
 * The frame every page shares: a title, an optional preview that stays in view
 * while the settings that change it scroll underneath, then the page itself.
 */
export function Page({
  title,
  icon,
  blurb,
  preview,
  children,
}: {
  title: string;
  icon?: ReactNode;
  blurb?: string;
  preview?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-160 px-6 pb-4">
        <header className="flex items-center gap-3 pt-4.5 pb-3.5">
          {icon}
          <div className="min-w-0">
            <h1 className="heading text-[17px] leading-tight">{title}</h1>
            {blurb && <p className="mt-0.5 text-[12px] text-ink-500">{blurb}</p>}
          </div>
        </header>
        {preview && (
          <div
            className="sticky top-0 z-20 -mx-6 -mt-3 mb-1 bg-ink-900 px-6 pt-3 pb-3 after:pointer-events-none
                       after:absolute after:inset-x-0 after:top-full after:h-3 after:bg-linear-to-b after:from-ink-900"
          >
            {preview}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
