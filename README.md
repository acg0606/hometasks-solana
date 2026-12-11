# HomeTasks Solana — MVP (CoinGecko Long Tail · Consumer Apps · Superteam Earn)

Tarefas de casa em família, com recompensa em USDC na **Solana Devnet**.
Quem financia a tarefa aprova a conclusão. Quem faz recebe **90%** da
recompensa em USDC de demonstração (HTUSD); **10%** vão para o pote da
casa. Cada membro tem um personagem com foto, que vira NFT na devnet, e
cada tarefa concluída rende um selo (NFT de conquista). Os saldos ganhos
podem ser investidos (simulação) em opções DeFi de Solana.

> **DEMO — Solana Devnet apenas, carteiras temporárias, sem dinheiro real.**
> Nenhum valor real está envolvido. Não usar em mainnet.

## Status

MVP funcional, com o fluxo completo: família → pote → tarefas →
pagamento na devnet → selo NFT → gamificação → DeFi simulado →
histórico. Ver [DEMO.md](./DEMO.md) para o roteiro de demonstração em
3 minutos.

**App ao vivo (Vercel): https://hometasks-solana.vercel.app**
— deploy de produção `dpl_GKmEYZYWvdLcKr7pgWoL9yZdXgUm` (10 Dec 2026),
projeto Vercel `hometasks-solana` (`prj_PF6kojFxFNwUG4wzkl7X0uaPCyxG`).
O proxy de preços CoinGecko Pro (`/api/prices`, `source: 'live-pro'`)
está ao vivo no mesmo domínio.

## Como rodar

```bash
npm install
cp .env.example .env   # opcional; só define a URL do proxy de preços
npm run dev            # http://localhost:5173
npm run proxy          # proxy local de preços CoinGecko Pro (precisa de COINGECKO_PRO_API_KEY no ambiente)
npm run build          # checagem de tipos + build de produção
npm run lint           # oxlint
```

> Nota de versão: o app usa **React 19** (padrão do template Vite
> atual). O `@solana/wallet-adapter` mais recente publica seus tipos
> contra o React 19 — com React 18 + `@types/react` 18 o build quebra
> em `TS2786` nos providers do adapter. Por isso o app ficou no React 19.

## Telas

| Aba | O que faz |
| --- | --- |
| **Início** | Resumo da família, pote, resumo da semana e ranking por XP. Botão "Carregar família de exemplo". |
| **Família** | Criar membros com foto (reduzida para 256px), carteira temporária de devnet por membro, airdrop de 1 SOL de teste, reset. |
| **Tarefas** | Criar, assumir, concluir com fotos de antes/depois, aprovar (só o financiador) com pagamento na devnet, rejeitar com motivo. |
| **Pote** | Saldo HTUSD na devnet (real, lido da cadeia), equivalentes em BRL e SOL, pote da casa (10%) separado, depósito em BRL que cunha HTUSD, histórico de entradas. |
| **Personagens** | NFT do personagem de cada membro (Metaplex, devnet), galeria de NFTs (personagens + selos). |
| **DeFi** | Opções de investimento **simuladas** para os saldos ganhos (staking SOL, empréstimo USDC, troca HTUSD→SOL, manter parado). |
| **Histórico** | Linha do tempo das tarefas, com pagador, valores, fotos e links Solscan. |

## Avatares e visual de jogo (11 Dec 2026)

- **Gerador de avatar offline (`src/lib/avatar.ts`):** cada personagem nasce com um avatar SVG gerado localmente, sem nenhuma chamada de rede — fundo em gradiente, tom de pele, cabelo (6 estilos × 8 cores), olhos (4 estilos), acessório (óculos, coroa, fones, faixa) e roupa. Determinístico: a mesma semente gera sempre o mesmo avatar; sem semente salva, os traços derivam da carteira do membro.
- **Criador de personagem (aba Família):** pré-visualização ao vivo, botão "Surpreenda-me" (gera traços aleatórios) e seletores de fundo, cabelo, olhos e acessório. A foto continua opcional — com foto, ela aparece no lugar do avatar. Membros existentes podem gerar outro avatar no cartão ("Gerar outro avatar").
- **Identidade gamificada:** herói em gradiente na Início, pódio no ranking (1º/2º/3º com coroa), barras de progresso de XP até o próximo nível, selo de nível no avatar, chamas de sequência, cartões com faixa em gradiente, recompensa da tarefa em pílula dourada e selos de conquista como cartas colecionáveis.
- **O avatar NÃO vai para o NFT:** o metadado do NFT de personagem continua o JSON estático (`public/nft/character.json`) com a imagem genérica — o Metaplex rejeita URIs com mais de 200 caracteres e um SVG em data-URI estouraria esse limite. Avatar e foto vivem só na interface, e as telas deixam isso claro. O fluxo de cunhagem não mudou.

## Como a API do CoinGecko é usada

- **Endpoint (via proxy):** `GET /api/prices` → `GET https://pro-api.coingecko.com/api/v3/simple/price?ids=solana,usd-coin&vs_currencies=brl,usd`
- **Uso:** cotação de SOL e USDC em BRL e USD para (1) converter a recompensa em R$ para HTUSD na criação da tarefa, (2) mostrar os saldos do pote em BRL e SOL, (3) converter os depósitos BRL → HTUSD e (4) avaliar as alocações DeFi simuladas.
- **Proxy server-side (opção B, decisão de 10 Dec 2026):** a chave Pro **nunca chega ao navegador**. O frontend chama só `/api/prices` (`VITE_COINGECKO_PROXY_URL`, padrão `/api/prices`); a chave Pro (plano Analyst do hackathon, até 31 Dec 2026) vive só como variável de ambiente no servidor — `COINGECKO_PRO_API_KEY` — e o proxy devolve apenas os preços, com `source: 'live-pro'` e cache de ~60 s. Implementação: `api/prices.ts` (função serverless na Vercel, sem dependências novas) e `server/proxy.mjs` (mesma lógica para dev local, `npm run proxy`, só localhost). Em caso de falha do proxy (502), o app cai para a API pública sem chave (`source: 'live'`).
- **Sem chave no frontend:** não existe mais `VITE_COINGECKO_API_KEY` — valores `VITE_*` são embutidos no bundle JS publicado e vazariam uma chave. Verificado por grep no `dist/` (ver "Sem segredos commitados").
- **Deploy (Vercel):** `vercel.json` (Vite + serverless). **Ao vivo desde 10 Dec 2026:** projeto `hometasks-solana` na Vercel, deploy de produção em https://hometasks-solana.vercel.app, com `COINGECKO_PRO_API_KEY` definida como variável de ambiente **sensitive** (Production + Preview) no dashboard da Vercel — nunca no repositório. O deploy é feito por upload direto dos ficheiros-fonte (sem integração Git, porque a GitHub App ainda não está instalada no repo); ver `vite.config.ts`: o `base` é `/` na Vercel (`VERCEL=1` durante o build) e `/hometasks-solana/` no GitHub Pages. No GitHub Pages não há função serverless: `/api/prices` devolve 404 e o app usa a API pública.
- **Fallback com rótulo:** se a API falhar (429, rede, resposta incompleta), o app usa a última cotação salva em cache no navegador e marca como `stale` (`source: 'cache'`); sem nenhum cache, usa valores de referência embutidos (`source: 'fallback'`). A interface sempre mostra quando o preço não é ao vivo ("preço em cache (fallback)" / "cotação de referência (offline)").
- **Atribuição:** "Preços: CoinGecko" aparece nas telas de Pote, Tarefas e DeFi, com o horário da última atualização.
- **Acesso à API:** o formulário de acesso à API do hackathon foi enviado em 9 Dec 2026 (conta Andre Gomes / acg0606@gmail.com). Acesso Analyst até 31 Dec 2026. **Verificado ao vivo em 10 Dec 2026:** proxy local com a chave Pro devolveu HTTP 200, `source: 'live-pro'`, SOL R$ 338,62 / US$ 59,59, USDC R$ 5,68 / US$ 0,9998, e o app no Chromium mostrou "atualizado agora mesmo", sem rótulo de desatualizado — captura em `docs/screenshots/06-prices-live-pro.png`. **Verificado ao vivo na Vercel em 10 Dec 2026:** `GET https://hometasks-solana.vercel.app/api/prices` devolveu HTTP 200, `source: 'live-pro'`, SOL R$ 340,71 / US$ 59,95, USDC R$ 5,68 / US$ 0,9998, `updatedAt: 2026-12-10T12:01:45Z`; o app aberto no Chromium (perfil novo, como um avaliador) mostrou Início e Pote com SOL R$ 340,56 / USDC R$ 5,68, "Preços: CoinGecko" e "atualizado agora mesmo", sem rótulo de desatualizado e sem erros de consola.
- **Código:** `src/lib/prices.ts` (`fetchPrices`, `brlToUsdc`, `usdcToBrl`, `usdcToSol`, `FALLBACK_PRICES`), `api/prices.ts`, `server/proxy.mjs`.

## Como a Solana é usada

Tudo na **devnet** (`https://api.devnet.solana.com`, sobrescrevível por
`VITE_SOLANA_RPC_URL` — apenas para outro endpoint devnet).

- **Carteiras temporárias:** cada membro ganha uma carteira gerada no navegador (`Keypair.generate()`), guardada em `localStorage`. São carteiras de demonstração, sem valor real. O app nunca pede carteira externa para o fluxo principal (Phantom/Solflare estão configurados no `App.tsx`, mas o fluxo de demo usa as carteiras temporárias).
- **SOL de teste:** airdrop de 1 SOL na página Família. Atenção: o airdrop automático do RPC público da devnet está **fechado** (HTTP 410 "faucet is closed") — ver a seção "NFT: mint ao vivo verificado" abaixo.
- **Token HTUSD ("HomeTasks Demo USD"):** token SPL próprio, 6 decimais, 1 HTUSD ≈ 1 USDC. **NÃO é USDC real.** Criado na primeira utilização; a autoridade de mint é a Carteira do Pote (desvio documentado da especificação original, mantido por compatibilidade — sem ele, os pagamentos quebram). Mint, Carteira do Pote e Carteira da Casa vivem no `localStorage` (`hometasks-solana-demo-mint`, `-pot-wallet`, `-house-wallet`). O depósito cunha HTUSD para o financiador e transfere para a Carteira do Pote — duas transações SPL reais na devnet, com links no Solscan.
- **Pagamentos:** na aprovação, duas transferências SPL reais do pote: 90% ao executor, 10% à casa. A regra "só o financiador aprova" é aplicada na interface **e** em `lib/payout.ts`. Idempotente: se a primeira transferência já foi e a segunda falhar, a repetição reutiliza a assinatura — nunca paga duas vezes. Falha no pagamento não conclui a tarefa (ela continua `awaiting_approval`).
- **Quem recebe os 10%:** se a família tem um membro com papel `casa` ("Pote da casa"), os 10% vão para a carteira temporária **desse membro**; sem membro `casa`, vão para a carteira dedicada da casa (`hometasks-solana-house-wallet`). Fonte única da verdade: `src/lib/house.ts`. A página do Pote mostra qual dos dois está recebendo e o saldo na cadeia dessa carteira.
- **NFTs (Metaplex Token Metadata via Umi):** `createNft` cria mint + metadados + master edition + 1 token numa só transação. Os metadados vivem num JSON estático servido pelo app (`public/nft/character.json` / `badge.json`) e o `uri` do NFT aponta para ele. NÃO usar `data:` URI embutida: o programa Token Metadata rejeita URIs com mais de 200 caracteres (`UriTooLong`, erro 0xd) — um JSON base64 tinha 461 caracteres e o mint ao vivo falhou assim em 9 Dec 2026. O nome on-chain é truncado para 32 **bytes** UTF-8 (acentos contam 2 bytes — truncar por caracteres quebrava o selo com `Name too long`, erro 0xb). A **foto do personagem NÃO vai para a blockchain** (grande demais); o campo `image` aponta para a imagem genérica do app (`/nft/character.svg` ou `/nft/badge.svg`) e a interface diz isso. Custo: ~0,02–0,05 SOL por mint na devnet.
  - **Personagem:** `mintCharacterNft(member)` — dono e pagador é a carteira do próprio membro. Idempotente (botão some depois de cunhado).
  - **Selo de tarefa:** `mintTaskBadge(connection, doerKeypair, task)` — cunhado automaticamente após o pagamento aprovado, com a carteira do executor. **Se a cunhagem falhar, o pagamento NÃO é desfeito**: aparece o aviso "Pagamento feito, selo NFT pendente — tente novamente" com botão de tentar de novo. Nunca é inventado mint ou assinatura.
- **DeFi: SIMULADO.** As alocações (staking SOL estilo Marinade/Jito ~7% a.a., empréstimo USDC estilo Kamino ~5,2% a.a., troca HTUSD→SOL estilo Jupiter, manter parado) são apenas registros no `localStorage` (`hometasks-solana-defi-v1`). Nenhuma transação vai para protocolo DeFi nenhum. Os APYs são valores de referência aproximados, não consultados ao vivo (a API `simple/price` do CoinGecko não fornece APY). O saldo investível é o que o membro ganhou em tarefas concluídas.
- **Gamificação:** ao concluir uma tarefa (pagamento aprovado), o executor ganha **10 XP + 1 XP a cada R$ 5,00** de recompensa (ex.: R$ 10,00 = 12 XP). **Nível = floor(XP / 100) + 1**. **Sequência (streak)** = dias consecutivos com pelo menos uma tarefa concluída, recalculada a partir das tarefas concluídas (com tolerância de 1 dia). O ranking da família aparece na página Início. O membro `casa` não ganha XP. Código: `src/lib/gamification.ts`.

## O que é REAL, SIMULADO e NÃO VERIFICADO

| Item | Estado |
| --- | --- |
| Preços CoinGecko (SOL/USDC em BRL/USD) | **Real** (API Pro via proxy server-side, `source: 'live-pro'`, verificado 10 Dec 2026; API pública como fallback) |
| Carteiras temporárias, airdrop, saldos SOL | **Real** na devnet (airdrop do RPC fechado — usar faucet.solana.com) |
| Token HTUSD, depósitos, pagamentos 90/10 | **Real** na devnet (transações SPL com assinatura no Solscan) |
| NFT de personagem e selo | **Real** na devnet — **mint ao vivo VERIFICADO 9 Dec 2026** (ver abaixo) |
| XP, nível, sequência, ranking | **Real** no app (regras locais, a partir das tarefas concluídas) |
| Alocações DeFi e rendimentos | **Simulado** (só localStorage; nenhum protocolo é chamado) |
| Fotos de antes/depois | **Real** no app (só localStorage; nunca vão para a cadeia) |

### NFT: mint ao vivo verificado (9 Dec 2026)

Mints ao vivo na devnet, com a carteira de teste `8A9V17umXg8apkBrBY39y2CqbXHBQY5WZdnPUWNkBgAp` (1 SOL do faucet web):

- `node scripts/test-mint.mjs` (com `FUNDED_SECRET_KEY`): mint `7Noz5c5Mt253Jmi2FPThqeWo94hkJex26LzSnULwkNDP`, tx `pyCv2zCcFBJePwUUZcoPug65KX8ofZ7iSNi3QP6aLR5g9D4DtcQuCj5Pcxb7GaZiG8EKETwAGWLtsP7pS1XaHTP` (finalizada, metadados on-chain conferidos: nome "Teste Personagem HomeTasks", símbolo HTCHAR, URI curta).
- No app (fluxo completo): NFT do personagem da Mãe `EfoezNa1GgyN8cGM2ybhRTJo972AEbK9CuqquJG7dEr7` (tx `3gwEk2gcmzsUSykcWRvDtVvKVGRfhTfnHwobURxkwSweh6oSpJz3o2kSAREFNxT3hCwzaD9U8miANUNkJ2fjHxxq`) e selo automático da tarefa `6b4VNNAwz4kMFxBAgHpAer5bCrd7Nky5qxoWcc9BRfZk` (tx `4Z5PQnpcq7WTGGgz8k7UfDykYxtBPvPfsvF1iqEuCoucrBXqyoq39kDqQdoJPZ9MFwSmqGDcpk9KiV2oNtD2493r`).
- Pagamento 90/10 verificado na cadeia no mesmo fluxo: 1,647 HTUSD para a executora e 0,183 HTUSD para a casa, de um pote de 18,348623 HTUSD (depósito de R$ 100,00).

Dois bugs encontrados e corrigidos nesse teste (ver `src/lib/nft.ts`):

- A URI `data:` embutida (461 caracteres) estourava o limite on-chain de 200 caracteres do campo `uri` (`UriTooLong`, 0xd). Corrigido: metadados em JSON estático servido pelo app.
- O nome do selo era truncado por caracteres, não por bytes UTF-8, e estourava os 32 bytes on-chain (`Name too long`, 0xb). Corrigido: `truncateNftName` trunca por bytes.
- A assinatura gravada vinha como lista de bytes (`String(Uint8Array)`) em vez de base58 — o link "ver no Solscan" do NFT ficava quebrado. Corrigido: `base58.deserialize(signature)[0]`.

O airdrop do RPC público da devnet continua fechado (HTTP 410: *"faucet is closed, use faucet.solana.com"*); `faucet.solana.com` exige resolver um captcha Cloudflare Turnstile no navegador. Para financiar uma carteira de teste nova:

1. Abrir https://faucet.solana.com e pedir **1 SOL de teste** para o endereço da carteira.
2. Converter a chave secreta para base58 e rodar:
   ```bash
   FUNDED_SECRET_KEY=<chave secreta em base58> node scripts/test-mint.mjs
   ```
3. Se imprimir `Mint:` + `Signature:` (base58) com links do Solscan, o mint ao vivo está verificado.

## Estado e dados

- **Store:** Zustand + persistência em `localStorage`, chave `hometasks-solana-v1` (`src/store.ts`, `src/types.ts`). Sem backend.
- **Chaves no localStorage:** `hometasks-solana-v1` (estado), `hometasks-solana-demo-mint`, `hometasks-solana-pot-wallet`, `hometasks-solana-house-wallet`, `hometasks-solana-prices-cache`, `hometasks-solana-defi-v1`, `hometasks-solana-acting-member`.
- **Família de exemplo:** `seedDemoFamily()` — 5 membros (Mãe, Pai André, Filha, Filho e Pote da casa) e 3 tarefas de exemplo. O pote começa zerado de propósito: o saldo precisa existir de verdade na devnet (o pagamento confere o saldo na cadeia), então o primeiro depósito é que cria o token HTUSD e o saldo. Idempotente.
- **Reset:** "Limpar todos os dados (demo)" na página Início.

## Regras do projeto

- **Devnet apenas** — `VITE_SOLANA_RPC_URL` aponta para a devnet. Nunca apontar para mainnet neste repositório.
- **Sem segredos commitados** — carteiras de demonstração são geradas no navegador e vivem só no localStorage. Nunca commitar `.env` nem chaves. A chave Pro do CoinGecko vive só como variável de ambiente no servidor (`COINGECKO_PRO_API_KEY`); o frontend não tem nenhuma chave — verificado por grep no `dist/` após o build (nenhuma ocorrência da chave nem de `x-cg-pro-api-key` no bundle). A chave secreta de teste em `/tmp/test-wallet.json` não entra no repositório.
- **Backend mínimo: só o proxy de preços** — o estado vive em localStorage; a única peça de servidor é `api/prices.ts` (Vercel) / `server/proxy.mjs` (dev), que chama a API Pro do CoinGecko e devolve só os preços.
- **PT-BR primeiro** — interface em português, simples para quem não é do mundo cripto.
- **Sem links no chat das tarefas** — as mensagens são texto; as fotos são prova de conclusão, não anexo de conversa.

## Capturas de tela

Capturas do app rodando em `http://localhost:5173` (família de exemplo carregada):

![Início — resumo, ranking e resumo da semana](./docs/screenshots/01-home.png)
![Tarefas — criar, assumir e aprovar](./docs/screenshots/02-tarefas.png)
![Pote — saldo HTUSD, depósito e histórico](./docs/screenshots/03-pote.png)
![Personagens — NFT do personagem e galeria](./docs/screenshots/04-personagens.png)
![DeFi — opções simuladas para o saldo ganho](./docs/screenshots/05-defi.png)
![Preços ao vivo via proxy Pro — sem rótulo de desatualizado](./docs/screenshots/06-prices-live-pro.png)

> Se as imagens acima não renderizarem, ver a pasta [`docs/screenshots/`](./docs/screenshots/).

## Prazo do hackathon

Submissão até **15 de dezembro de 2026, 23:59 UTC** (Superteam Earn — CoinGecko Long Tail Consumer Apps).
