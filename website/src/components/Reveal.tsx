import type { ReactNode } from "react";
import { motion } from "motion/react";
import clsx from "clsx";

/** Fades and lifts its children in the first time they scroll into view. */
export function Reveal({
  children,
  delay = 0,
  y = 20,
  className,
  dir,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  dir?: "ltr" | "rtl";
}) {
  return (
    <motion.div
      dir={dir}
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -60px 0px" }}
      transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

/**
 * The heading every section opens with: a numbered label, a big title, and a
 * line of text beside it on wide screens.
 */
export function SectionHead({
  n,
  label,
  title,
  children,
  dark,
}: {
  n: string;
  label: string;
  title: ReactNode;
  children?: ReactNode;
  dark?: boolean;
}) {
  return (
    <Reveal className="grid gap-5 lg:grid-cols-[1.4fr_1fr] lg:items-end lg:gap-16">
      <div>
        <p className={clsx("flex items-center gap-3 text-[12.5px] font-semibold tracking-[0.14em] uppercase", dark ? "text-white/45" : "text-faint")}>
          <span className="font-mono tracking-normal">{n}</span>
          <span className={clsx("h-px w-8", dark ? "bg-white/20" : "bg-line")} />
          {label}
        </p>
        <h2 className="h-display mt-4 text-[40px] min-[400px]:text-[46px] sm:text-[64px]">{title}</h2>
      </div>
      {children && (
        <p className={clsx("max-w-sm text-[16px] leading-relaxed lg:pb-2", dark ? "text-white/55" : "text-mute")}>{children}</p>
      )}
    </Reveal>
  );
}
