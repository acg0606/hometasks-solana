// Barra de progresso de XP até o próximo nível.
// Usa as regras de lib/gamification.ts (100 XP por nível).
import { xpToNextLevel } from '../lib/gamification';

export function XpBar({
  xp,
  level,
  className,
}: {
  xp: number;
  level: number;
  className?: string;
}) {
  const toNext = xpToNextLevel(xp);
  const inLevel = 100 - toNext;
  const pct = Math.max(0, Math.min(100, inLevel));
  return (
    <div className={className}>
      <div className="flex items-center justify-between text-xs font-medium">
        <span className="text-violet-700">
          Nv. {level} · {xp} XP
        </span>
        <span className="text-slate-500">
          faltam {toNext} XP para o Nv. {level + 1}
        </span>
      </div>
      <div
        className="mt-1 h-2.5 overflow-hidden rounded-full bg-violet-100"
        role="progressbar"
        aria-valuenow={inLevel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Progresso de XP para o nível ${level + 1}`}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-400 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
