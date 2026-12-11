// Criador de avatar: pré-visualização ao vivo, botão "Surpreenda-me"
// (gera traços aleatórios) e seletores simples de fundo, cabelo e
// acessório. Tudo local e offline — os traços escolhidos são salvos
// no membro e viram o avatar dele em todo o app.

import { Dices, Glasses, Palette, Scissors, Sparkles } from 'lucide-react';
import { Avatar } from './Avatar';
import {
  AVATAR_ACCESSORIES,
  AVATAR_BACKGROUNDS,
  AVATAR_EYES,
  AVATAR_HAIR_COLORS,
  AVATAR_HAIR_STYLES,
  randomTraits,
  type AvatarTraits,
} from '../lib/avatar';

function Swatch({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-bold transition ${
        active
          ? 'scale-110 border-violet-600 shadow-md'
          : 'border-transparent hover:scale-105 hover:border-violet-300'
      }`}
    >
      {children}
    </button>
  );
}

export function AvatarCreator({
  traits,
  onChange,
}: {
  traits: AvatarTraits;
  onChange: (t: AvatarTraits) => void;
}) {
  const reroll = () =>
    onChange(randomTraits(Math.floor(Math.random() * 1_000_000_000)));
  return (
    <div className="rounded-2xl border-2 border-violet-200 bg-gradient-to-br from-violet-50 via-white to-fuchsia-50 p-4">
      <div className="flex flex-wrap items-start gap-4">
        <div className="text-center">
          <Avatar traits={traits} size={120} className="shadow-lg ring-4 ring-white" />
          <p className="mt-2 text-xs font-medium text-slate-500">
            Seu personagem
          </p>
        </div>
        <div className="min-w-0 flex-1 space-y-4">
          <button
            type="button"
            onClick={reroll}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:from-violet-700 hover:to-fuchsia-700"
          >
            <Dices className="h-4 w-4" aria-hidden />
            Surpreenda-me
          </button>
          <p className="text-xs text-slate-500">
            Sem foto? Sem problema — cada personagem já nasce com um avatar.
            Toque em "Surpreenda-me" ou ajuste os traços abaixo.
          </p>

          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Palette className="h-3.5 w-3.5" aria-hidden /> Fundo
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {AVATAR_BACKGROUNDS.map(([c1, c2], i) => (
                <Swatch
                  key={i}
                  label={`Fundo ${i + 1}`}
                  active={traits.bg === i}
                  onClick={() => onChange({ ...traits, bg: i })}
                >
                  <span
                    className="h-full w-full rounded-full"
                    style={{ background: `linear-gradient(135deg, ${c1}, ${c2})` }}
                  />
                </Swatch>
              ))}
            </div>
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Scissors className="h-3.5 w-3.5" aria-hidden /> Cabelo
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {AVATAR_HAIR_STYLES.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onChange({ ...traits, hairStyle: i })}
                  aria-pressed={traits.hairStyle === i}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    traits.hairStyle === i
                      ? 'bg-violet-600 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-violet-300'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {AVATAR_HAIR_COLORS.map((c, i) => (
                <Swatch
                  key={c}
                  label={`Cor de cabelo ${i + 1}`}
                  active={traits.hairColor === i}
                  onClick={() => onChange({ ...traits, hairColor: i })}
                >
                  <span className="h-full w-full rounded-full" style={{ background: c }} />
                </Swatch>
              ))}
            </div>
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Sparkles className="h-3.5 w-3.5" aria-hidden /> Olhos
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {AVATAR_EYES.map((e, i) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onChange({ ...traits, eyes: i })}
                  aria-pressed={traits.eyes === i}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    traits.eyes === i
                      ? 'bg-violet-600 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-violet-300'
                  }`}
                >
                  {e.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Glasses className="h-3.5 w-3.5" aria-hidden /> Acessório
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {AVATAR_ACCESSORIES.map((a, i) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onChange({ ...traits, accessory: i })}
                  aria-pressed={traits.accessory === i}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    traits.accessory === i
                      ? 'bg-violet-600 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-violet-300'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
