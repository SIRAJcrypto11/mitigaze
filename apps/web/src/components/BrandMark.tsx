/** MitiGaze mark: radar arcs over a water-level line inside a shield-like circle. Uses currentColor + accent var. */
export function BrandMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden>
      <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="1.75" />
      <path d="M16 16 L16 4.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" opacity="0.55" />
      <path d="M8.5 12.5a8.5 8.5 0 0 1 15 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M11.6 13.6a4.8 4.8 0 0 1 8.8 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="16" cy="16" r="1.9" fill="var(--accent)" />
      <path d="M5.5 21.2c2 0 2-1.4 4-1.4s2 1.4 4 1.4 2-1.4 4-1.4 2 1.4 4 1.4 2-1.4 4-1.4" stroke="var(--accent)" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={"text-base tracking-tight " + className}><span className="font-medium">Miti</span><span className="font-semibold text-accent">Gaze</span></span>;
}
