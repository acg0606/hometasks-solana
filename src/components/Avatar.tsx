// Avatar do personagem: imagem gerada localmente (SVG, offline).
// A foto enviada pelo usuário, quando existe, continua ganhando do
// avatar gerado — o avatar é o visual padrão de quem não enviou foto.

import { useMemo } from 'react';
import { avatarSvg, traitsForMember, type AvatarTraits } from '../lib/avatar';
import type { Member } from '../types';

interface AvatarProps {
  /** Traços prontos (prioridade) ou membro (gera da carteira dele). */
  traits?: AvatarTraits;
  member?: Member;
  /** Tamanho em px (largura = altura). */
  size?: number;
  className?: string;
  title?: string;
}

export function Avatar({ traits, member, size = 64, className, title }: AvatarProps) {
  const resolved = useMemo<AvatarTraits | null>(() => {
    if (traits) return traits;
    if (member) return traitsForMember(member);
    return null;
  }, [traits, member]);
  if (!resolved) return null;
  return (
    <span
      className={`inline-block shrink-0 overflow-hidden ${className ?? ''}`}
      style={{ width: size, height: size, borderRadius: '22%' }}
      title={title}
      // O SVG é gerado pelo nosso próprio código (lib/avatar.ts), sem
      // nenhum conteúdo vindo do usuário — seguro para injetar.
      dangerouslySetInnerHTML={{ __html: avatarSvg(resolved) }}
    />
  );
}

/** Imagem do personagem: foto do usuário, se houver, senão o avatar gerado. */
export function MemberImage({
  member,
  size = 64,
  className,
  rounded = 'rounded-2xl',
}: {
  member: Member;
  size?: number;
  className?: string;
  rounded?: string;
}) {
  if (member.photoDataUrl) {
    return (
      <img
        src={member.photoDataUrl}
        alt={`Foto de ${member.name}`}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className={`shrink-0 object-cover ${rounded} ${className ?? ''}`}
      />
    );
  }
  return <Avatar member={member} size={size} className={className} title={`Avatar de ${member.name}`} />;
}
