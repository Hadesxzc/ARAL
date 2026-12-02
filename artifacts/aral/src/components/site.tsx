import { useState, type ComponentProps, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/assessment", label: "Assessment", match: ["/assessment"] },
  { href: "/jobs", label: "Jobs", match: ["/jobs"] },
  { href: "/programs", label: "Programs", match: ["/programs"] },
  { href: "/about", label: "About", match: ["/about", "/model"] },
];

export function Logo() {
  return (
    <Link href="/" className="flex items-center rounded-md" aria-label="ARAL home">
      {/* Wordmark from brand/logo/final/aral-wordmark-reversed.svg; the wedge is the accent. */}
      <svg height="30" viewBox="0 0 393 173.5" aria-hidden className="w-auto">
        <g transform="translate(23,-16)" fill="var(--color-ink)">
          <path fillRule="evenodd" d="M0,128a61.5,61.5 0 1,0 123,0a61.5,61.5 0 1,0 -123,0ZM27,128a34.5,34.5 0 1,0 69,0a34.5,34.5 0 1,0 -69,0Z" />
          <rect x="97" y="68" width="26" height="120" />
          {/* graduation cap on the first a: base follows the bowl, tilted 8° */}
          <path transform="rotate(-8 61.5 128)" d="M-10.5,42.5L61.5,23.21L133.5,42.5L101.5,53.22V85.31A58.5,58.5 0 0,0 21.5,85.31V53.22Z" />
          <rect x="-16.7" y="51.35" width="10" height="38" />
          <rect x="135" y="68" width="26" height="120" />
          <path d="M135,118A50,50 0 0,1 185,68h14v24h-14A24,26 0 0,0 161,118Z" />
          <path fillRule="evenodd" d="M207,128a61.5,61.5 0 1,0 123,0a61.5,61.5 0 1,0 -123,0ZM234,128a34.5,34.5 0 1,0 69,0a34.5,34.5 0 1,0 -69,0Z" />
          <rect x="304" y="68" width="26" height="120" />
          <path d="M268.5,128L268.5,98.5A29.5,29.5 0 0,1 285.84,151.87Z" fill="var(--color-accent)" />
          <rect x="344" y="16" width="26" height="172" />
        </g>
      </svg>
    </Link>
  );
}

function NavItem({ href, label, match, onClick, mobile }: { href: string; label: string; match: string[]; onClick?: () => void; mobile?: boolean }) {
  const [location] = useLocation();
  const active = match.includes(location);
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "text-[14px] whitespace-nowrap transition-colors duration-150",
        mobile
          ? cn("flex h-10 items-center rounded-lg px-3", active ? "bg-raised text-ink" : "text-ink-2 hover:bg-raised/60")
          : cn("relative flex h-16 items-center px-1",
              active ? "text-ink after:absolute after:inset-x-0 after:bottom-[-1px] after:h-[2px] after:rounded-full after:bg-accent"
                     : "text-ink-2 hover:text-ink"),
      )}
    >
      {label}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b bg-page/90 backdrop-blur-md">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
            {NAV.map((n) => <NavItem key={n.href} {...n} />)}
          </nav>
          <button className="flex size-9 items-center justify-center rounded-lg text-ink-2 hover:bg-raised md:hidden"
            aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? <X size={18} strokeWidth={1.5} /> : <Menu size={18} strokeWidth={1.5} />}
          </button>
        </div>
        {open && (
          <nav aria-label="Main" className="flex flex-col gap-0.5 border-t px-3 py-3 md:hidden">
            {NAV.map((n) => <NavItem key={n.href} {...n} mobile onClick={() => setOpen(false)} />)}
          </nav>
        )}
      </header>

      {children}
    </div>
  );
}

/** A standard page inside the shell: a 56px title bar, then content. */
export function Page({ children, className, title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <AppShell>
      {title && (
        <div className="flex h-14 items-center justify-between gap-4 border-b px-4 sm:px-8">
          <h1 className="truncate text-[15px] font-medium text-ink">{title}</h1>
          {actions}
        </div>
      )}
      <main className={cn("mx-auto w-full max-w-[1440px] px-4 sm:px-8", className)}>{children}</main>
    </AppShell>
  );
}

const SIZES = {
  sm: "h-8 px-3 text-[13px] rounded-lg",
  md: "h-9 px-4 text-[13px] rounded-[10px]",
  lg: "h-11 px-5 text-[14px] rounded-[10px]",
};
const VARIANTS = {
  primary: "bg-accent text-accent-ink hover:bg-accent-hover",
  secondary: "bg-raised text-ink border border-line-strong hover:bg-[#e9e5da]",
  ghost: "text-ink-2 hover:bg-raised hover:text-ink",
};

type BtnStyle = { size?: keyof typeof SIZES; variant?: keyof typeof VARIANTS };

export function buttonClass({ size = "md", variant = "primary" }: BtnStyle = {}) {
  return cn(
    "inline-flex select-none items-center justify-center gap-2 font-medium whitespace-nowrap",
    "transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]",
    "disabled:pointer-events-none disabled:opacity-40",
    SIZES[size],
    VARIANTS[variant],
  );
}

export function Button({ size, variant, className, ...props }: ComponentProps<"button"> & BtnStyle) {
  return <button className={cn(buttonClass({ size, variant }), className)} {...props} />;
}

export function ButtonLink({ href, size, variant, className, children }: { href: string; className?: string; children: ReactNode } & BtnStyle) {
  return (
    <Link href={href} className={cn(buttonClass({ size, variant }), className)}>
      {children}
    </Link>
  );
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("rounded-2xl border bg-card", className)} {...props} />;
}

export function SectionTitle({ children, meta }: { children: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-[15px] font-medium text-ink">{children}</h2>
      {meta && <div className="text-[13px] text-ink-3">{meta}</div>}
    </div>
  );
}

export function SimulatedNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-[13px] text-ink-3", className)}>
      Prototype. The model is trained on simulated survey responses built on real O*NET tasks and
      Eloundou et al. exposure labels, until the POARD survey is collected.
    </p>
  );
}
