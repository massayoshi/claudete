import { cn } from "@/lib/utils"

/** Neutral placeholder brand: a tooth inside a cloud, plus the app name. Replace with your own logo. */
export const APP_NAME = "Claudete"

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 48" className={className} aria-hidden="true">
      <path
        d="M16 44a12 12 0 0 1-1.6-23.9A17 17 0 0 1 47 15.5 14.5 14.5 0 0 1 49.5 44Z"
        fill="currentColor"
        opacity="0.18"
      />
      <path
        d="M24.5 13c3.2 0 5 1.4 7.5 1.4S36.3 13 39.5 13c4.6 0 7.5 3.6 7.5 8.6 0 4.1-1.6 7-2.6 10.6-1 3.8-1.4 9.8-4.8 9.8-3.5 0-3.3-7.4-7.6-7.4s-4.1 7.4-7.6 7.4c-3.4 0-3.8-6-4.8-9.8-1-3.6-2.6-6.5-2.6-10.6 0-5 2.9-8.6 7.5-8.6Z"
        fill="currentColor"
      />
    </svg>
  )
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-brand", className)}>
      <LogoMark className="h-[1.6em] w-auto shrink-0" />
      {!compact && (
        <span className="font-bold tracking-tight lowercase" style={{ letterSpacing: "-0.02em" }}>
          claud<span className="font-normal">ete</span>
        </span>
      )}
    </span>
  )
}
