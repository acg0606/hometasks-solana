// Gerador de avatar determinístico e 100% offline (SVG).
// Sem nenhuma chamada de rede: cada personagem é desenhado na hora a
// partir de traços (fundo, pele, cabelo, olhos, acessório, roupa) e de
// uma semente numérica. A mesma semente gera sempre o mesmo avatar.
//
// Por que o avatar NÃO vai para o NFT: o metadado do NFT de personagem
// é um JSON estático servido pelo app (public/nft/character.json) e o
// programa Metaplex Token Metadata rejeita URIs com mais de 200
// caracteres — um SVG em data-URI estouraria esse limite (ver
// lib/nft.ts). O avatar gerado vive só na interface; o NFT continua
// apontando para a imagem genérica, como já acontecia com a foto.
// Nada aqui finge que o avatar está on-chain.

export interface AvatarTraits {
  /** Semente que gerou estes traços (reroll = nova semente). */
  seed: number;
  /** Índice do gradiente de fundo. */
  bg: number;
  /** Índice do tom de pele. */
  skin: number;
  /** Índice do estilo de cabelo. */
  hairStyle: number;
  /** Índice da cor do cabelo. */
  hairColor: number;
  /** Índice do estilo de olhos. */
  eyes: number;
  /** Índice do acessório. */
  accessory: number;
  /** Índice da cor da roupa. */
  outfit: number;
}

/** Gradientes de fundo (pares de cores). */
export const AVATAR_BACKGROUNDS: Array<[string, string]> = [
  ['#7c3aed', '#ec4899'], // violeta → rosa
  ['#2563eb', '#06b6d4'], // azul → ciano
  ['#059669', '#84cc16'], // verde → lima
  ['#ea580c', '#f59e0b'], // laranja → âmbar
  ['#db2777', '#f43f5e'], // rosa → vermelho
  ['#4f46e5', '#8b5cf6'], // índigo → violeta
  ['#0891b2', '#22c55e'], // ciano → verde
  ['#b45309', '#dc2626'], // âmbar escuro → vermelho
];

/** Tons de pele. */
export const AVATAR_SKINS = [
  '#f7d7b0',
  '#f2c89b',
  '#e8b07f',
  '#c98d5f',
  '#a06b42',
  '#8a5a3b',
];

/** Estilos de cabelo. */
export const AVATAR_HAIR_STYLES = [
  { id: 'spiky', label: 'Espetado' },
  { id: 'curly', label: 'Cacheado' },
  { id: 'bob', label: 'Chanel' },
  { id: 'bun', label: 'Coque' },
  { id: 'mohawk', label: 'Moicano' },
  { id: 'cap', label: 'Boné' },
] as const;

/** Cores de cabelo. */
export const AVATAR_HAIR_COLORS = [
  '#2b2b2b',
  '#6b4226',
  '#a34d1f',
  '#e8c15a',
  '#c0392b',
  '#3b82f6',
  '#ec4899',
  '#8b5cf6',
];

/** Estilos de olhos. */
export const AVATAR_EYES = [
  { id: 'happy', label: 'Feliz' },
  { id: 'dot', label: 'Bolinha' },
  { id: 'wink', label: 'Piscando' },
  { id: 'star', label: 'Estrela' },
] as const;

/** Acessórios. */
export const AVATAR_ACCESSORIES = [
  { id: 'none', label: 'Nenhum' },
  { id: 'glasses', label: 'Óculos' },
  { id: 'crown', label: 'Coroa' },
  { id: 'headphones', label: 'Fones' },
  { id: 'headband', label: 'Faixa' },
] as const;

/** Cores de roupa. */
export const AVATAR_OUTFITS = [
  '#7c3aed',
  '#2563eb',
  '#059669',
  '#ea580c',
  '#db2777',
  '#0891b2',
  '#65a30d',
  '#dc2626',
];

/** Hash simples (FNV-1a) de uma string para uma semente numérica. */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** PRNG determinístico (mulberry32) a partir de uma semente. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gera traços aleatórios (mas determinísticos) a partir de uma semente. */
export function randomTraits(seed: number): AvatarTraits {
  const rng = mulberry32(seed);
  const pick = (n: number) => Math.floor(rng() * n);
  return {
    seed,
    bg: pick(AVATAR_BACKGROUNDS.length),
    skin: pick(AVATAR_SKINS.length),
    hairStyle: pick(AVATAR_HAIR_STYLES.length),
    hairColor: pick(AVATAR_HAIR_COLORS.length),
    eyes: pick(AVATAR_EYES.length),
    accessory: pick(AVATAR_ACCESSORIES.length),
    outfit: pick(AVATAR_OUTFITS.length),
  };
}

/** Traços de um membro: os salvos, ou os gerados da carteira dele
 *  (estáveis entre sessões, pois a carteira não muda). */
export function traitsForMember(member: {
  avatarTraits?: AvatarTraits;
  avatarSeed?: number;
  walletPublicKey: string;
}): AvatarTraits {
  if (member.avatarTraits) return member.avatarTraits;
  const seed = member.avatarSeed ?? hashSeed(member.walletPublicKey);
  return randomTraits(seed);
}

function hairSvg(t: AvatarTraits): string {
  const c = AVATAR_HAIR_COLORS[t.hairColor];
  switch (AVATAR_HAIR_STYLES[t.hairStyle]?.id ?? 'spiky') {
    case 'curly':
      return (
        `<circle cx="62" cy="64" r="14" fill="${c}"/><circle cx="80" cy="52" r="15" fill="${c}"/>` +
        `<circle cx="100" cy="48" r="15" fill="${c}"/><circle cx="120" cy="52" r="15" fill="${c}"/>` +
        `<circle cx="138" cy="64" r="14" fill="${c}"/>` +
        `<path d="M54 96 Q52 46 100 46 Q148 46 146 96 Q128 66 100 66 Q72 66 54 96 Z" fill="${c}"/>`
      );
    case 'bob':
      return (
        `<path d="M52 104 Q48 42 100 42 Q152 42 148 104 L136 104 Q140 62 100 62 Q60 62 64 104 Z" fill="${c}"/>` +
        `<rect x="50" y="86" width="14" height="34" rx="7" fill="${c}"/>` +
        `<rect x="136" y="86" width="14" height="34" rx="7" fill="${c}"/>`
      );
    case 'bun':
      return (
        `<path d="M54 96 Q52 46 100 46 Q148 46 146 96 Q128 66 100 66 Q72 66 54 96 Z" fill="${c}"/>` +
        `<circle cx="100" cy="38" r="14" fill="${c}"/>`
      );
    case 'mohawk':
      return `<path d="M92 18 h16 v44 q-8 10 -16 0 Z" fill="${c}"/>`;
    case 'cap':
      return (
        `<path d="M54 90 Q52 42 100 42 Q148 42 146 90 L146 94 L54 94 Z" fill="${c}"/>` +
        `<ellipse cx="100" cy="94" rx="56" ry="8" fill="${c}"/>` +
        `<circle cx="100" cy="46" r="5" fill="#ffffff" opacity="0.85"/>`
      );
    case 'spiky':
    default:
      return (
        `<path d="M54 94 Q48 52 76 46 L86 28 L96 48 L106 26 L118 48 L130 30 L136 50 Q152 58 146 94 Q130 62 100 62 Q70 62 54 94 Z" fill="${c}"/>`
      );
  }
}

function eyesSvg(t: AvatarTraits): string {
  const dark = '#26221f';
  switch (AVATAR_EYES[t.eyes]?.id ?? 'happy') {
    case 'dot':
      return `<circle cx="78" cy="94" r="4.5" fill="${dark}"/><circle cx="122" cy="94" r="4.5" fill="${dark}"/>`;
    case 'wink':
      return (
        `<path d="M70 94 Q78 87 86 94" stroke="${dark}" stroke-width="3" fill="none" stroke-linecap="round"/>` +
        `<circle cx="122" cy="94" r="4.5" fill="${dark}"/>`
      );
    case 'star':
      return (
        `<path d="M78 84 L81 91 L88 94 L81 97 L78 104 L75 97 L68 94 L75 91 Z" fill="#f59e0b"/>` +
        `<path d="M122 84 L125 91 L132 94 L125 97 L122 104 L119 97 L112 94 L119 91 Z" fill="#f59e0b"/>`
      );
    case 'happy':
    default:
      return (
        `<path d="M70 96 Q78 88 86 96" stroke="${dark}" stroke-width="3" fill="none" stroke-linecap="round"/>` +
        `<path d="M114 96 Q122 88 130 96" stroke="${dark}" stroke-width="3" fill="none" stroke-linecap="round"/>`
      );
  }
}

function accessorySvg(t: AvatarTraits): string {
  switch (AVATAR_ACCESSORIES[t.accessory]?.id ?? 'none') {
    case 'glasses':
      return (
        `<g stroke="#26221f" stroke-width="3" fill="rgba(255,255,255,0.25)">` +
        `<circle cx="78" cy="94" r="12"/><circle cx="122" cy="94" r="12"/>` +
        `<path d="M90 94 h20 M66 92 L56 88 M134 92 L144 88" fill="none"/></g>`
      );
    case 'crown':
      return (
        `<polygon points="68,54 76,30 88,46 100,24 112,46 124,30 132,54" fill="#fbbf24" stroke="#d97706" stroke-width="2" stroke-linejoin="round"/>` +
        `<circle cx="100" cy="42" r="3" fill="#ec4899"/><circle cx="76" cy="42" r="2.5" fill="#3b82f6"/><circle cx="124" cy="42" r="2.5" fill="#3b82f6"/>`
      );
    case 'headphones':
      return (
        `<path d="M56 98 Q56 48 100 48 Q144 48 144 98" stroke="#26221f" stroke-width="8" fill="none" stroke-linecap="round"/>` +
        `<rect x="48" y="90" width="16" height="26" rx="7" fill="#7c3aed"/>` +
        `<rect x="136" y="90" width="16" height="26" rx="7" fill="#7c3aed"/>`
      );
    case 'headband':
      return `<path d="M54 80 Q100 60 146 80 L146 90 Q100 72 54 90 Z" fill="${AVATAR_OUTFITS[t.outfit]}"/>`;
    case 'none':
    default:
      return '';
  }
}

/**
 * SVG completo do avatar (200×200). Devolve a string do `<svg>` — o
 * componente `Avatar` injeta essa string; `avatarDataUri` a transforma
 * em data-URI para uso em `<img>`.
 */
export function avatarSvg(t: AvatarTraits): string {
  const [bg1, bg2] = AVATAR_BACKGROUNDS[t.bg] ?? AVATAR_BACKGROUNDS[0];
  const skin = AVATAR_SKINS[t.skin] ?? AVATAR_SKINS[0];
  const outfit = AVATAR_OUTFITS[t.outfit] ?? AVATAR_OUTFITS[0];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="Avatar do personagem">` +
    `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/>` +
    `</linearGradient></defs>` +
    `<rect width="200" height="200" fill="url(#bg)"/>` +
    `<circle cx="168" cy="26" r="16" fill="#ffffff" opacity="0.15"/>` +
    `<circle cx="24" cy="170" r="22" fill="#ffffff" opacity="0.12"/>` +
    `<path d="M38 200 Q38 152 100 152 Q162 152 162 200 Z" fill="${outfit}"/>` +
    `<path d="M100 178 l4 8 9 1 -6.5 6 1.5 9 -8 -4.5 -8 4.5 1.5 -9 -6.5 -6 9 -1 Z" fill="#ffffff" opacity="0.9"/>` +
    `<rect x="88" y="126" width="24" height="28" rx="8" fill="${skin}"/>` +
    `<circle cx="52" cy="96" r="9" fill="${skin}"/>` +
    `<circle cx="148" cy="96" r="9" fill="${skin}"/>` +
    `<circle cx="100" cy="96" r="48" fill="${skin}"/>` +
    hairSvg(t) +
    `<ellipse cx="66" cy="112" rx="9" ry="5" fill="#f472b6" opacity="0.45"/>` +
    `<ellipse cx="134" cy="112" rx="9" ry="5" fill="#f472b6" opacity="0.45"/>` +
    eyesSvg(t) +
    `<path d="M82 118 Q100 132 118 118" stroke="#7c2d12" stroke-width="3.5" fill="none" stroke-linecap="round"/>` +
    accessorySvg(t) +
    `</svg>`
  );
}

/** Data-URI do avatar, para uso em `<img src>` (UI local apenas). */
export function avatarDataUri(t: AvatarTraits): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(avatarSvg(t))}`;
}
