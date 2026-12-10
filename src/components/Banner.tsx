import { FlaskConical } from 'lucide-react';

/** Faixa persistente de aviso: o app é só uma demonstração na devnet. */
export default function Banner() {
  return (
    <div className="bg-amber-400 text-amber-950">
      <div className="mx-auto flex max-w-5xl items-center justify-center gap-2 px-4 py-2 text-center text-sm font-semibold">
        <FlaskConical className="h-4 w-4 shrink-0" aria-hidden />
        <span>
          DEMO — Solana Devnet apenas, carteiras temporárias, sem dinheiro
          real
        </span>
      </div>
    </div>
  );
}
