# DEMO — HomeTasks Solana (roteiro para o avaliador, 3 minutos)

> **Devnet apenas, sem dinheiro real.** O app roda em `http://localhost:5173`
> (`npm run dev`) ou na URL do deploy (GitHub Pages). Tudo em PT-BR.

## Antes de começar (30 s, uma única vez)

```bash
npm install
npm run dev   # http://localhost:5173
```

Se o navegador estiver limpo, os dados começam vazios — o passo 1
carrega a família de exemplo.

## O fluxo em 3 minutos

### 1. Início — carregar a família de exemplo (20 s)

1. Na aba **Início**, clicar em **"Carregar família de exemplo"**.
2. Aparecem 5 membros (Mãe, Pai André, Filha, Filho e **Pote da casa**), cada um com uma carteira temporária de devnet.
3. Na mesma tela: resumo da semana e **ranking da família por XP**.

### 2. Pote — depositar R$ 100 e ver o saldo real na devnet (40 s)

1. Aba **Pote**.
2. O saldo começa zerado (o pote de exemplo não inventa saldo: o pagamento confere o saldo real na devnet).
3. Em **"Depositar no pote"**, deixar o financiador (ex.: Mãe) e o valor **R$ 100,00**, clicar em **"Depositar no pote"**.
4. O app cunha HTUSD (USDC de demonstração, 1 HTUSD ≈ 1 USDC) e transfere para a Carteira do Pote — **duas transações reais na devnet**.
5. Clicar em **"ver no Solscan"** nos dois links (cunhagem e transferência) para conferir na cadeia.
6. O saldo do pote passa a mostrar o valor real lido da devnet, com equivalentes em BRL e SOL (CoinGecko).

> Se o depósito falhar por falta de SOL de teste: ir em **Família** e, no cartão do membro financiador, clicar em **"Pedir SOL no faucet"** (abre https://faucet.solana.com): copiar o endereço da carteira do membro, colar no faucet, pedir 1 SOL de teste e voltar ao app para atualizar o saldo. O airdrop automático do RPC está fechado (HTTP 410) — o botão "Tentar airdrop automático" é só um best-effort e falha mostrando a mesma orientação.

### 3. Tarefas — criar, assumir, concluir com fotos e aprovar (60 s)

1. Aba **Tarefas**. No topo, escolher **"Você está agindo como: Mãe"**.
2. Clicar em **"Criar tarefa"**: título ex. *"Lavar a louça"*, categoria Cozinha, recompensa **R$ 10,00** (≈ 1,83 HTUSD na cotação do CoinGecko — o formulário mostra a conversão e a divisão 90/10). Criar.
3. Trocar para **"Você está agindo como: Filha"** e clicar em **"Assumir esta tarefa"**.
4. Em **"Concluir com prova"**, enviar a **foto do antes** e a **foto do depois** (qualquer imagem do computador ou foto da câmera) e clicar em **"Enviar para aprovação"**.
5. Trocar para **"Você está agindo como: Mãe"** (quem financiou é quem aprova). Conferir as fotos e clicar em **"Aprovar e pagar"**.
6. O app faz **duas transações reais na devnet**: 90% para a Filha e 10% para o Pote da casa — os dois links **"ver no Solscan"** aparecem no cartão da tarefa.
7. A Filha ganha **12 XP** (10 fixos + 1 a cada R$ 5,00) e a sequência dela é atualizada — ver o ranking na aba **Início**.

### 4. Personagens — NFT do personagem e selo da tarefa (30 s)

1. Aba **Personagens**.
2. No cartão de um membro com SOL de teste, clicar em **"Criar NFT do personagem"**.
   - O NFT é cunhado na devnet (Metaplex) e aparece com mint + transação no Solscan.
   - **Atenção — bloqueador conhecido:** a cunhagem precisa de ~0,05 SOL de teste na carteira do membro. O airdrop automático do RPC está fechado (HTTP 410); é preciso pedir 1 SOL em https://faucet.solana.com para o endereço da carteira dele — o cartão do membro, na página Família, tem o botão "Pedir SOL no faucet" com a orientação — ou transferir SOL de teste de outro membro da demo. Sem SOL, o app mostra o erro em PT-BR e o link do faucet — **nada é inventado**: sem SOL, não há mint. (Na gravação v2, o Filho tinha 0 SOL e foi financiado com 0,1 SOL de teste da Filha, na devnet — tx `4JDpjbf2vQKXumivAfpyvM2LXTqzCfNXZLYEfMTjdWVHbZKZf34a1stC4LQhAq9oQS1dD6g4EBc9bFMURZ6c2xHx`.)
3. O **selo da tarefa** é cunhado automaticamente após a aprovação do passo 3 (mesma regra de SOL). Se a cunhagem do selo falhar, o pagamento **não** é desfeito: aparece o aviso *"Pagamento feito, selo NFT pendente — tente novamente"* com botão de tentar de novo.
4. Aba **Personagens**, seção **"Selos de tarefas concluídas"**, mostra o selo com links do Solscan.

### 5. DeFi — investir o saldo ganho (simulado) (20 s)

1. Aba **DeFi**.
2. O saldo **"Ganho em tarefas (90%)"** da Filha mostra o que ela recebeu no passo 3, em HTUSD, BRL e SOL (CoinGecko).
3. Escolher a opção **"Emprestar USDC e render"** (estilo Kamino, ~5,2% a.a. de referência), valor ex. **1 HTUSD**, clicar em **"Investir (simulado)"**.
4. A alocação aparece em **"Minhas alocações (simuladas)"** com o rendimento simulado em 30 dias.
5. O banner deixa claro: **"SIMULADO — devnet apenas, sem transação real em protocolo DeFi"**.

### 6. Histórico — conferir tudo (10 s)

1. Aba **Histórico**: a tarefa concluída aparece com executor, financiador, valores, fotos de antes/depois, as duas transações do pagamento e o selo NFT.

## Roteiro do vídeo de demonstração (3 minutos)

Narração em EN, legendas em EN queimadas (o app é PT-BR). Um take por cena, sem cortes complicados. Roteiro completo em `demo/narration-en.md`.

> **Vídeo gravado (v2, 10 Dec 2026):** `demo/hometasks-solana-demo-en.mp4`, 166,5 s, narração EN + legendas. Fluxo completo verificado na devnet, com preços ao vivo via proxy Pro (`source: 'live-pro'`, sem rótulo de desatualizado): depósito R$ 100 (17,61 HTUSD), tarefa "Lavar as panelas do almoço" R$ 10 paga 90/10, NFT do personagem do Filho (mint `FeXeSQGsUmaB2C6q3u7492U3aueABRKnLkw1cR2Kny6V`, tx `gVVJf56hQFehcrws2bKgi8bAFdFQ3EzXGhKsN8LA3cCL3bJUKBZsfCJ9Uow4ZNDcFYexMi92cVT4qVyNv5hhpiW`) e selo da tarefa (mint `EEtW2tW19ShubELzbeqAQP2EWB3tnXJpeF826pLhmdHM`).

| Cena | Tempo | O que mostrar | Narração (PT-BR) |
| --- | --- | --- | --- |
| 1 — Abertura | 0:00–0:25 | Tela Início, clicar em "Carregar família de exemplo". | "O HomeTasks transforma tarefas de casa em recompensa em USDC na Solana. A família toda tem carteira de demonstração na devnet — sem dinheiro real." |
| 2 — Pote | 0:25–0:55 | Aba Pote, depositar R$ 100, abrir um link do Solscan. | "A mãe deposita cem reais no pote. O app cunha um token de demonstração, o HTUSD, e a transação aparece no Solscan." |
| 3 — Tarefa | 0:55–1:40 | Criar a tarefa, assumir como Filha, enviar as duas fotos, aprovar como Mãe. | "A mãe cria a tarefa. A filha assume, faz o trabalho e envia a foto do antes e do depois. Só quem financiou aprova — e o pagamento vai na hora." |
| 4 — Pagamento | 1:40–2:05 | Cartão da tarefa concluída com os dois links do Solscan; ranking na Início. | "Noventa por cento para quem fez, dez por cento para o pote da casa. E a filha ainda ganha XP e sobe no ranking da família." |
| 5 — NFTs | 2:05–2:35 | Aba Personagens: criar o NFT do personagem e mostrar o selo da tarefa. | "O personagem vira NFT na devnet, e cada tarefa concluída rende um selo de conquista — também NFT." |
| 6 — DeFi e fecho | 2:35–3:00 | Aba DeFi: investir 1 HTUSD (simulado); tela Histórico. | "O saldo ganho pode ser investido em opções DeFi de Solana — nesta demo, de forma simulada. Tudo fica registrado no histórico, com links na blockchain. HomeTasks: tarefa feita, recompensa na carteira." |

> Nota honesta para o vídeo: se o faucet da devnet estiver fechado no momento da gravação, a cena 5 mostra o erro em PT-BR com o link do faucet em vez de um mint — e a narração diz que a cunhagem precisa de SOL de teste do faucet. Não gravar um mint falso.

## Checklist rápido do avaliador

- [ ] Preços ao vivo do CoinGecko (ou rótulo de fallback) nas telas Pote/Tarefas/DeFi
- [ ] Depósito com 2 transações no Solscan (devnet)
- [ ] Pagamento 90/10 com 2 transações no Solscan (devnet)
- [ ] Fotos de antes/depois visíveis no cartão e no Histórico
- [ ] XP/nível/sequência atualizados no ranking
- [ ] NFT de personagem e selo (com SOL de teste no faucet — ver README)
- [ ] DeFi marcado como SIMULADO, sem transação real em protocolo
