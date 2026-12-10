// Polyfills de Node para o navegador — importar ANTES de qualquer
// módulo que use Solana (primeiro import de main.tsx).
//
// @solana/web3.js (e o Umi/Metaplex por baixo dele) referenciam o
// `Buffer` do Node durante a avaliação do módulo. O Vite 8 não injeta
// polyfills Node automaticamente — sem isto, o app quebra no arranque
// com `ReferenceError: Buffer is not defined` e a tela fica em branco
// (o `root` nem chega a renderizar). O pacote `buffer` é uma
// dependência direta do projeto só por causa disto.

import { Buffer } from 'buffer';

if (typeof globalThis.Buffer === 'undefined') {
  (globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}
