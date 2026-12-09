import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium", {
  variants: {
    tone: {
      neutral: "border-white/10 bg-white/5 text-slate-300",
      purple: "border-brand-purple/30 bg-brand-purple/15 text-violet-200",
      green: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
      red: "border-red-500/30 bg-red-500/15 text-red-300",
      amber: "border-amber-500/30 bg-amber-500/15 text-amber-300",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...p }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...p} />;
}
