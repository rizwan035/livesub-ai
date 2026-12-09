import { AnimatePresence, motion } from "framer-motion";
import { FolderOpen, History, LayoutDashboard, Menu, Settings, X } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { AnimatedBackground } from "@/components/ui/AnimatedBackground";
import { Logo } from "@/components/ui/Logo";
import { api } from "@/services/api";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/app/projects", label: "My Projects", icon: FolderOpen },
  { to: "/app/history", label: "Subtitle History", icon: History },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

function titleFor(path: string) {
  if (path.startsWith("/app/projects")) return "My Projects";
  if (path.startsWith("/app/history")) return "Subtitle History";
  if (path.startsWith("/app/settings")) return "Settings";
  if (path.startsWith("/app/editor")) return "Subtitle Editor";
  return "Dashboard";
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-8 p-5">
      <Logo to="/" />
      <nav className="flex flex-col gap-1">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} onClick={onNavigate}
            className={({ isActive }) => cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
              isActive ? "bg-gradient-to-r from-brand-purple/25 to-brand-blue/15 text-white ring-1 ring-brand-purple/30"
                : "text-slate-400 hover:bg-white/5 hover:text-white")}>
            <Icon className="h-[18px] w-[18px]" /> {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function AppShell() {
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState<boolean | null>(null);
  const loc = useLocation();

  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    let alive = true;
    const check = () => api.health().then(() => alive && setOnline(true)).catch(() => alive && setOnline(false));
    check();
    const t = setInterval(check, 20000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <div className="min-h-screen">
      <AnimatedBackground />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-white/10 bg-ink-900/60 backdrop-blur-xl lg:block">
        <SidebarContent />
      </aside>

      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/60 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
              exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-50 w-64 border-r border-white/10 bg-ink-900 lg:hidden"
              initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: "spring", damping: 28, stiffness: 300 }}>
              <button aria-label="Close menu" className="absolute right-3 top-4 text-slate-400" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button>
              <SidebarContent onNavigate={() => setOpen(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-white/10 bg-ink-950/70 px-4 backdrop-blur-xl sm:px-8">
          <div className="flex items-center gap-3">
            <button aria-label="Open menu" className="rounded-lg p-2 text-slate-300 hover:bg-white/10 lg:hidden" onClick={() => setOpen(true)}>
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-lg font-semibold text-white">{titleFor(loc.pathname)}</h1>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300"
            title={online ? "Backend connected" : "Backend unreachable"}>
            <span className={cn("h-2 w-2 rounded-full", online === null ? "bg-slate-500" : online ? "bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400" : "bg-red-400")} />
            {online === null ? "Checking…" : online ? "Backend online" : "Backend offline"}
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8"><Outlet /></main>
      </div>
    </div>
  );
}
