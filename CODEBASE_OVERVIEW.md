# Documentação Técnica e Arquitetura do UNO Discord Activity
> **Guia Completo do Código-Fonte para IAs e Desenvolvedores**  
> *Este documento descreve detalhadamente cada arquivo, classe, protocolo de rede, mecânica de jogo e otimização do projeto.*

---

## 1. Visão Geral do Projeto

Este projeto é um jogo multiplayer online de cartas **UNO** desenvolvido especificamente para rodar como uma **Discord Activity** (Embedded App) ou como webapp independente.

### Pilha de Tecnologias (Tech Stack):
- **Cliente:** JavaScript Moderno (ES6+ Modules), HTML5, CSS3 avançado (GPU accelerated, responsivo para desktop e mobile), empacotado com **Vite**.
- **Servidor:** **Node.js**, **Express**, **Colyseus** (servidor de salas com sincronização de estado via WebSockets binários), e **dotenv**.
- **SDK Discord:** `@discord/embedded-app-sdk` para autenticação OAuth2, obtenção do avatar, nome de usuário e contexto de canal/instância no Discord.
- **Áudio:** Web Audio API e pool de elementos HTML5 Audio com pré-carregamento.

---

## 2. Estrutura de Diretórios

```
.
├── client/                      # Aplicação frontend (Vite)
│   ├── index.html               # Ponto de entrada HTML do cliente
│   ├── package.json             # Dependências e scripts do cliente
│   ├── vite.config.js           # Configurações do Vite (porta, proxies, base path)
│   ├── public/                  # Arquivos estáticos
│   │   ├── sounds/              # Efeitos sonoros em MP3/OGG
│   │   └── themes/              # Texturas e logos de baralhos temáticos (One Piece, etc.)
│   └── src/                     # Código-fonte do cliente
│       ├── main.js              # Inicialização do app, handshake Discord e máquina de telas
│       ├── audio/
│       │   └── SoundManager.js  # Gerenciador de áudio, BGM e Audio Pool com zero latência
│       ├── game/
│       │   ├── AnimationManager.js # Efeitos visuais 3D, animação de cartas, partículas
│       │   ├── CardRenderer.js     # Renderização visual dos elementos de cartas UNO
│       │   ├── CoinManager.js      # Economia de moedas e persistência de baralhos adquiridos
│       │   ├── DeckThemes.js       # Definição e metadados dos temas de baralhos
│       │   ├── GameManager.js      # Controlador principal da partida (mesa, mão, oponentes)
│       │   ├── PlayerRenderer.js   # [Legado/Protótipo] Renderizador inicial de jogadores
│       │   └── TableRenderer.js    # [Legado/Protótipo] Renderizador inicial da mesa
│       ├── network/
│       │   └── NetworkManager.js   # Conexão WebSocket com o Colyseus e entrada em salas
│       ├── styles/
│       │   ├── animations.css   # Keyframes de animações (3D flips, pulses, celebrações)
│       │   ├── cards.css        # Estilos, sombras, cores e temas visuais das cartas
│       │   ├── game.css         # Estilos da mesa de jogo, HUD, oponentes e chat
│       │   ├── lobby.css        # Estilos da sala de espera, avatares, bots e regras
│       │   ├── main.css         # Reset, variáveis CSS globais e menu inicial
│       │   └── shop.css         # Estilos da loja de baralhos temáticos
│       └── ui/
│           ├── ColorPicker.js   # [Componente avulso] Modal seletor de cor
│           ├── CustomModal.js   # Sistema de modais, alertas e prompts elegantes
│           ├── GameOverScreen.js # Tela de encerramento, pódio, moedas e revanche
│           ├── Lobby.js         # Sala de espera (jogadores, bots, regras, pronto)
│           ├── MainMenu.js      # Menu principal (Criar sala, Entrar por código, Loja)
│           ├── Shop.js          # Interface da Loja para compra e equipamento de baralhos
│           └── UnoButton.js     # [Componente avulso] Botão interativo de UNO
├── server/                      # Aplicação backend (Node.js + Colyseus)
│   ├── package.json             # Dependências e scripts do servidor
│   ├── data/
│   │   └── users.json           # Banco de dados em arquivo JSON para moedas e baralhos
│   └── src/
│       ├── index.js             # Servidor HTTP/Express, WebSocket Colyseus e OAuth2 Discord
│       ├── database/
│       │   └── UserDatabase.js  # Camada de persistência de usuários, saldo e inventário
│       ├── game/
│       │   ├── BotAI.js         # Inteligência artificial dos Bots (fácil, médio, difícil)
│       │   ├── Card.js          # Classe modelo de carta individual
│       │   ├── Deck.js          # Baralho UNO de 108 cartas, embaralhamento e descarte
│       │   └── UnoGame.js       # Regras e lógica pura do jogo UNO
│       ├── rooms/
│       │   └── UnoRoom.js       # Sala do Colyseus (ciclo de vida, rede, mensagens e turnos)
│       └── schema/
│           └── GameState.js     # Estrutura de dados sincronizada automaticamente via rede
├── package.json                 # Monorepo root com workspaces npm (client e server)
└── CODEBASE_OVERVIEW.md         # Este documento de referência completa
```

---

## 3. Detalhamento Arquivo por Arquivo

### 3.1. Cliente (`client/src/`)

#### `client/src/main.js`
- **Função:** Ponto de entrada do cliente frontend.
- **O que faz:**
  1. Inicializa o Discord Embedded App SDK (`discordSdk.ready()`) se estiver rodando dentro do Discord, ou cria dados fictícios (*mock*) para desenvolvimento local no navegador.
  2. Gerencia o fluxo de autenticação OAuth2 via endpoint `/api/token` no servidor.
  3. Inicializa o `CoinManager` associado ao ID do jogador.
  4. Mantém a máquina de estados de telas (`currentScreen`):
     - `MainMenu`: Exibido quando não há sala ativa.
     - `Lobby`: Quando a sala está na fase `"lobby"`.
     - `GameManager`: Quando a fase é `"playing"`.
     - `GameOverScreen`: Quando a fase é `"finished"`.
  5. Inscreve-se nas mudanças de estado do Colyseus (`room.onStateChange`) usando batching com `requestUpdateGameView` para 60fps constantes.
  6. Chama `currentScreen.destroy()` antes de alternar de tela para garantir limpeza de timers e ouvintes de rede.

#### `client/src/network/NetworkManager.js`
- **Função:** Gerenciamento da conexão de rede com o servidor.
- **O que faz:**
  - `createClient()`: Detecta o protocolo (`ws:` ou `wss:`), identifica se o cliente está dentro do iframe do Discord (`discordsays.com`) para direcionar o tráfego pelo proxy reverso do Discord (`/.proxy`), ou se conecta diretamente à porta local (ex.: 3001).
  - `joinRoom(client, instanceId, playerInfo)`: Executa `client.joinOrCreate('uno_room', ...)` passando o código da sala e dados do perfil.

#### `client/src/audio/SoundManager.js`
- **Função:** Sistema de áudio com síntese procedural e reprodução com zero latência.
- **O que faz:**
  - Singleton `SoundManager.getInstance()`.
  - **Audio Pool:** Mantém um pool de elementos `Audio` reciclados para cada arquivo de som (`card_play`, `card_draw`, `turn`, `uno`, `select`, etc.), evitando recriação de objetos, vazamento de memória e latência de decode.
  - Web Audio API (`AudioContext`): Gera efeitos procedurais de sintetizador (ruído branco, filtros, osciladores de frequências) para cliques, moedas e acentos de temas.
  - Suporte a Música de Fundo (BGM) contínua e persistência do estado mutado no `localStorage`.

#### `client/src/game/GameManager.js`
- **Função:** Coração do jogo no cliente durante a partida.
- **O que faz:**
  - Monta a estrutura DOM da mesa (`buildDOM()`), feltro 3D, monte de compra, pilha de descarte e botões de ação.
  - **Reconciliação Cirúrgica de DOM (In-Place Diffing):**
    - `renderHand`: Reutiliza nós `.card` existentes baseando-se no `card.id`. Em vez de destruir a mão a cada segundo ou clique com `innerHTML = ''`, apenas atualiza classes, ordem visual, transformações CSS e badges.
    - `renderOpponents`: Reutiliza slots de oponentes sem recriar avatares (elimina recarregamento de imagens).
    - `renderDiscardPile`: Em vez de redesenhar 10 cartas, empilha cirurgicamente a nova carta no topo com animação de impacto.
    - `renderLocalInfo`: Atualiza contadores e badges sem recriar o avatar local.
  - **Delegação de Eventos (`setupHandDelegation`):**
    - Associa os eventos de clique, toque longo (mobile) e botão direito (desktop) diretamente ao `#local-hand`, eliminando dezenas de closures alocadas a cada rodada.
  - **Mecânicas Especiais no Cliente:**
    - Empilhamento de cartas (*Stacking* de mesmo valor com cálculo de ponte de cor).
    - Botão de Corte instantâneo (*Jump-In*).
    - Troca de mão (Regra 7-0).
    - Desafio do +4 (*Draw 4 Bluff Challenge*).
    - Chat embutido com canais "Todos" e "Equipa" (Modo 2v2).
    - Sugestão de cartas e cores privada entre parceiros de equipe.
    - Botão de UNO e detecção de oponentes vulneráveis.

#### `client/src/game/CardRenderer.js`
- **Função:** Constrói elementos DOM de cartas individuais.
- **O que faz:**
  - `createCardElement(card, faceUp, small, overrideThemeId)`: Gera o elemento div com oval central, cantos superior e inferior com símbolos correspondentes.
  - Suporte ao baralho temático **One Piece**: Mapeia valores (0-9, skip, reverse, draw2, wild, wild_draw4) para personagens oficiais (Luffy, Zoro, Sanji, Ace, Law, Shanks, etc.) com imagem e moldura exclusiva.
  - `getSymbol(value)`: Converte valores de texto em glifos universais (`⊘`, `⟲`, `+2`, `★`, `+4`).

#### `client/src/game/AnimationManager.js`
- **Função:** Execução de animações e efeitos cinemáticos em 60fps.
- **O que faz:**
  - `flyCardToCenter`: Animação de cartas voando da mão do oponente para o centro da mesa usando `translate3d` acelerado por GPU.
  - `flyCardFromDeck`: Animação de compra saindo do monte para a mão.
  - `showCardPlayedBanner`: Notificação suspensa legível informando quem jogou qual carta.
  - `spawnParticles`: Sistema leve de partículas temáticas (ouro, fogo, pirata, portal).
  - Animações exclusivas One Piece: *ROOM de Law*, *Impacto Galáctico de Garp*, *Firebird Star de Usopp*, *Gyojin Karate de Jinbe* e *Sogeking*.
  - Animações de penalidades de desafio, rotação de mãos e confetes de vitória.

#### `client/src/game/CoinManager.js`
- **Função:** Gerenciador do inventário econômico local e sincronização com o servidor.
- **O que faz:**
  - Salva moedas ganhas e baralhos comprados com prefixo específico por usuário (`uno_u_<userId>_*`).
  - Funções: `getBalance()`, `addCoins(n)`, `spendCoins(n)`, `isDeckOwned(id)`, `equipDeck(id)`.
  - Dispara requisição HTTP ao servidor para persistir compras no `UserDatabase`.

#### `client/src/game/DeckThemes.js`
- **Função:** Catálogo de temas disponíveis para compra e uso.
- **Temas:**
  1. `default`: Clássico UNO (Gratuito).
  2. `onepiece`: One Piece (800 Moedas, personagens de anime, sons exclusivos de batalha).
  3. `naruto`: Naruto (1000 Moedas, efeitos de chakra).
  4. `rickandmorty`: Rick and Morty (1200 Moedas, portais interdimensionais).

#### `client/src/ui/MainMenu.js`
- **Função:** Interface inicial antes de entrar em uma sala.
- **O que faz:**
  - Exibe saldo de moedas, avatar do jogador e baralho equipado.
  - Permite alterar o nome de exibição localmente.
  - Botão "Create game": Gera código de 4 letras e cria uma sala.
  - Campo "Join with code": Permite entrar em salas de amigos por código.
  - Botão de acesso direto à Loja de Baralhos.

#### `client/src/ui/Lobby.js`
- **Função:** Sala de espera interativa antes de iniciar a partida.
- **O que faz:**
  - Exibe código da sala com botão de cópia de 1 clique.
  - Renderização cirúrgica dos slots dos jogadores (sem piscar a tela).
  - Adição e remoção de bots com seleção de dificuldade (Fácil, Médio, Difícil).
  - Modal de configuração de Regras da Casa (*Jump-In*, *7-0*, *Desafio do +4*, *Blitz Timer*, *Modo Duplas 2v2*).
  - Botão "Ready / Pronto" e botão "Start Game" exclusivo do anfitrião.
  - Alternador rápido de baralho equipado.

#### `client/src/ui/GameOverScreen.js`
- **Função:** Tela de celebração e pontuação final.
- **O que faz:**
  - Toca fanfarra de vitória ou som de derrota.
  - Mostra pódio ordenado por menor número de cartas restantes.
  - No Modo 2v2, coroa a dupla vencedora e distribui recompensas compartilhadas.
  - Calcula moedas ganhas: base de colocação + bônus de desempenho individual.
  - Botão "Jogar Novamente" que reseta a sala para a fase de lobby sem derrubar a conexão.

#### `client/src/ui/Shop.js`
- **Função:** Modal da loja de cosméticos.
- **O que faz:**
  - Lista todos os baralhos disponíveis, preços em moedas e pré-visualização.
  - Permite comprar novos baralhos e equipá-los instantaneamente.

#### `client/src/ui/CustomModal.js`
- **Função:** Substituição moderna para os `alert()` e `prompt()` nativos do navegador.
- **O que faz:**
  - Cria modais estilizados com textura marfim 3D, botões coloridos de UNO e suporte a callbacks assíncronos.

---

### 3.2. Servidor (`server/src/`)

#### `server/src/index.js`
- **Função:** Servidor web HTTP e WebSocket.
- **O que faz:**
  - Configura rotas Express com suporte a CORS e JSON.
  - Rota `POST /api/token`: Realiza a troca do authorization code OAuth2 com a API do Discord (`https://discord.com/api/oauth2/token`).
  - Rota de persistência de inventário sincronizada com `UserDatabase`.
  - Inicializa o `Colyseus.Server` usando `@colyseus/ws-transport` e registra a sala `uno_room` (`UnoRoom`).

#### `server/src/schema/GameState.js`
- **Função:** Estrutura de dados binária serializada pelo Colyseus.
- **Classes:**
  - `CardSchema`: `id`, `color`, `value`, `deckTheme`.
  - `PlayerSchema`: `id`, `sessionId`, `name`, `avatar`, `cards` (ArraySchema), `cardCount`, `isBot`, `hasCalledUno`, `isReady`, `isConnected`, `score`, `teamId`, `isAfk`.
  - `HouseRulesSchema`: `jumpIn`, `sevenZero`, `draw4Challenge`, `blitzTimer`, `teamMode`.
  - `GameStateSchema`: `phase`, `players` (MapSchema), `playerOrder`, `currentPlayerIndex`, `direction`, `discardPile`, `drawPileCount`, `currentColor`, `turnTimer`, `winnerId`, `winningTeam`, `stackCount`, `stackActive`, `hostId`, `roomCode`, `houseRules`.

#### `server/src/rooms/UnoRoom.js`
- **Função:** Gerenciador completo de sala e orquestrador de eventos de rede.
- **O que faz:**
  - `onCreate(options)`: Inicializa estado, regras padrão e relógio do servidor.
  - `onJoin(client, options)`: Associa jogadores à sala, restaura reconexões ou cria novos perfis.
  - `onLeave(client, consented)`: Trata desconexões gracefully; durante partidas ativas, jogadores desconectados são assumidos por bots automaticamente.
  - **Handlers de Mensagens:**
    - `play_card`: Jogada simples com validação de regras.
    - `play_stacked_cards`: Jogada de múltiplas cartas do mesmo número.
    - `draw_card`: Compra de carta do baralho (ou compra acumulada de penalidades de stack).
    - `pass_turn`: Passar a vez após comprar.
    - `call_uno`: Gritar UNO quando restar 1 carta.
    - `challenge_uno`: Pegar oponentes que não gritaram UNO a tempo (+2 cartas).
    - `jump_in`: Cortar a vez fora de turno com carta idêntica em número e cor.
    - `choose_seven_target`: Seleção de alvo para a troca de mão da regra 7-0.
    - `challenge_draw4`: Desafiar blefe de +4.
    - `suggest_card` & `suggest_color`: Comunicação tática privada entre parceiros de equipe (Modo 2v2).
    - `send_chat`: Chat de texto com canais Global e Equipe.
    - `send_emote`: Reações de emojis flutuantes.
  - **Temporizador de Turno e AFK:**
    - Controla o tempo de turno (30s normal ou 10s blitz).
    - Se o jogador esgotar o tempo, o servidor executa compra automática ou passa a vez, e marca o jogador como ausente (`isAfk = true`), ativando a IA temporária para não travar a mesa.

#### `server/src/game/UnoGame.js`
- **Função:** Lógica de negócio pura do jogo UNO (independente de rede).
- **O que faz:**
  - `isValidPlay(card, topCard, currentColor, stackActive)`: Valida se uma carta pode ser jogada sobre a mesa respeitando cor, número ou símbolo.
  - `applyCardEffects(cards, chosenColor)`: Processa efeitos de inversão (`reverse`), bloqueio (`skip`), compra (`draw2`, `wild_draw4`) e empilhamentos.
  - `checkWinCondition(player)`: Verifica se as cartas do jogador acabaram.
  - `calculateScore(cards)`: Calcula pontuações baseadas nas cartas restantes na mão.

#### `server/src/game/Deck.js`
- **Função:** Criação e embaralhamento do baralho UNO de 108 cartas.
- **O que faz:**
  - Contém 1 zero por cor (4 cartas), dois de 1 a 9, dois de skip, reverse e draw2 por cor (96 cartas), 4 Wild e 4 Wild Draw 4 (8 cartas).
  - Algoritmo Fisher-Yates de embaralhamento.
  - `reshuffle()`: Recicla a pilha de descarte mantendo a carta do topo quando o baralho de compra esgota.

#### `server/src/game/Card.js`
- **Função:** Modelo da carta no backend.
- **O que faz:** Representa cor, valor e pontuação oficial de cada carta.

#### `server/src/game/BotAI.js`
- **Função:** Inteligência artificial dos jogadores computadorizados.
- **O que faz:**
  - Avalia as cartas da mão e calcula a melhor jogada possível:
    - **Fácil:** Escolhe qualquer carta válida aleatoriamente; grita UNO com atraso proposital.
    - **Médio:** Prioriza cartas de mesma cor, tenta guardar cartas especiais e joga +2/+4 quando pressionado.
    - **Difícil:** Analisa a contagem de cartas dos oponentes, guarda +4 para momentos críticos, escolhe a cor com maior representação na sua mão, e desafia oponentes sem UNO instantaneamente.

#### `server/src/database/UserDatabase.js`
- **Função:** Persistência em disco (`server/data/users.json`).
- **O que faz:** Salva moedas acumuladas, estatísticas de partidas e baralhos adquiridos por cada usuário do Discord.

---

## 4. Ciclo de Vida e Fluxo de Telas

```mermaid
stateDiagram-v2
    [*] --> DiscordAuth: Handshake SDK / Mock
    DiscordAuth --> MainMenu: Autenticado
    MainMenu --> Lobby: Criar Sala ou Entrar por Código
    Lobby --> MainMenu: Sair da Sala
    Lobby --> Playing: Anfitrião inicia (Todos Prontos)
    Playing --> Playing: Loop de Turnos (Compra, Jogada, Efeitos)
    Playing --> Finished: Alguém zera a mão
    Finished --> Lobby: Revanche / Jogar Novamente
    Finished --> MainMenu: Sair
```

---

## 5. Protocolo Completo de Mensagens de Rede

### 5.1. Mensagens Cliente -> Servidor (`room.send(type, payload)`)

| Mensagem | Payload | Descrição |
| :--- | :--- | :--- |
| `set_ready` | `{ ready: boolean }` | Alterna status de pronto no lobby |
| `start_game` | `{}` | Anfitrião inicia a partida |
| `add_bot` | `{ difficulty: 'easy'\|'medium'\|'hard' }` | Adiciona um bot à sala |
| `remove_bot` | `{ botId: string }` | Remove um bot da sala |
| `update_house_rules` | `{ rules: HouseRules }` | Atualiza regras da sala |
| `set_deck_theme` | `{ theme: string }` | Notifica o tema de baralho equipado |
| `play_card` | `{ cardId: string, chosenColor?: string }` | Jogada de carta única |
| `play_stacked_cards` | `{ cardIds: string[], chosenColor?: string }` | Jogada de cartas empilhadas do mesmo número |
| `draw_card` | `{}` | Compra carta do monte |
| `pass_turn` | `{}` | Passa a vez após comprar uma carta |
| `call_uno` | `{}` | Declara UNO quando tem 1 ou 2 cartas |
| `challenge_uno` | `{ targetId: string }` | Contesta jogador que não falou UNO |
| `jump_in` | `{ cardId: string }` | Corta a vez fora de turno com carta idêntica |
| `choose_seven_target` | `{ targetId: string }` | Escolhe jogador para trocar de mão na regra 7 |
| `challenge_draw4` | `{ challenge: boolean }` | Desafia ou aceita o blefe da carta +4 |
| `suggest_card` | `{ targetId, cardId, cardName, ... }` | Sugere carta ao parceiro (Modo 2v2) |
| `suggest_color` | `{ targetId, suggestedColor, colorName }` | Sugere cor de coringa ao parceiro (Modo 2v2) |
| `send_chat` | `{ text: string, channel: 'all'\|'team' }` | Envia mensagem no chat de texto |
| `send_emote` | `{ emote: string }` | Envia reação de emoji flutuante |
| `restart_game` | `{}` | Reinicia a partida após o Game Over |

### 5.2. Mensagens Servidor -> Cliente (`room.onMessage(type, data)`)

| Mensagem | Payload | Efeito Visual no Cliente |
| :--- | :--- | :--- |
| `game_action_log` | `{ text, type }` | Ticker de logs no topo da mesa |
| `card_played` | `{ playerId, card, cards, deckTheme }` | Sons, banner de anúncio e voo 3D da carta |
| `card_drawn` | `{ card, canPlay }` | Efeito sonoro e HUD de carta comprada |
| `player_emote` | `{ playerId, emote }` | Balão de emoji flutuante sobre o avatar |
| `jump_in_alert` | `{ playerId, playerName }` | Tremor de tela e banner de corte instantâneo |
| `choose_swap_target` | `{ validTargets }` | Abre modal para escolher com quem trocar de mão |
| `hand_swapped` | `{ player1Id, player2Id }` | Animação cinemática de troca de mãos |
| `hands_rotated` | `{}` | Animação de rotação de todas as mãos na mesa |
| `prompt_challenge_draw4`| `{ targetName, count }` | Prompt na tela perguntando se quer contestar o +4 |
| `draw4_challenged` | `{ challengerName, wasBluff }` | Efeito sonoro e banner com resultado do blefe |
| `partner_card_suggested`| `{ cardId, cardName, senderName }` | Alerta privado e destaque pulsante na carta sugerida |
| `partner_color_suggested`| `{ suggestedColor, colorName }` | Alerta sonoro e destaque na roda de cores |
| `chat_message` | `{ senderName, text, channel, ... }` | Mensagem no painel do chat com badge de não lidas |
| `uno_called` | `{ playerId }` | Efeito de áudio e choque de tela do UNO |
| `uno_penalized` | `{ targetName, challengerName }` | Alerta de contestação e penalidade de +2 cartas |

---

## 6. Regras da Casa (House Rules)

O jogo possui um motor de regras avançadas configuráveis no lobby:
1. **Jump-In (Corte):** Se um jogador tiver exatamente a mesma carta (mesmo número e mesma cor) da que está no topo do descarte, ele pode jogá-la fora de sua vez imediatamente, roubando o turno.
2. **Regra 7-0:**
   - Jogar uma carta **7**: Permite ao jogador escolher qualquer outro participante da mesa e trocar todas as cartas de sua mão com ele.
   - Jogar uma carta **0**: Força todas as mãos de todos os jogadores a rodarem um passo na direção atual do jogo.
3. **Desafio do +4 (Draw 4 Bluff Challenge):**
   - Quem recebe um +4 pode escolher comprar as 4 cartas ou **desafiar** o blefe.
   - Se o desafiante estiver certo (quem jogou o +4 possuía carta da cor atual na mão), quem jogou compra 4 cartas de penalidade.
   - Se quem jogou o +4 estava limpo, o desafiante compra 6 cartas (4 do +4 + 2 de penalidade).
4. **Blitz Timer:** Reduz o tempo de tomada de decisão para apenas 10 segundos por turno, acelerando a partida.
5. **Modo Duplas 2v2 (Team Mode):**
   - Jogadores são divididos nas Equipes 1 e 2.
   - Parceiros veem as cartas um do outro viradas para cima.
   - Podem clicar em qualquer carta do parceiro para enviar uma dica privada (ex.: *"Sugeriu jogar Bloqueio"* ou *"Sugeriu a cor Azul"*).
   - O chat ganha a aba "Equipa" exclusiva.
   - Quando qualquer membro da equipe zera as cartas, a **dupla inteira vence** e divide a recompensa máxima.

---

## 7. Arquitetura de Performance e Otimizações

Para garantir 60fps constantes e resposta tátil imediata (especialmente em celulares rodando pelo Discord Mobile), o código foi otimizado com as seguintes diretrizes:

1. **Reconciliação Cirúrgica de DOM (In-Place Diffing):**
   - **Nunca** use `element.innerHTML = ''` no loop de renderização da mão ou dos oponentes.
   - As cartas são indexadas por `data-id`. Cartas existentes permanecem no DOM e apenas recebem toggles de classes (`playable`, `selected-stack`, etc.) e propriedades CSS.
   - Avatares de oponentes permanecem montados sem recarregar ou decodificar bitmaps novamente.
2. **Delegação de Eventos:**
   - Apenas 1 ouvinte global no container `#local-hand` captura cliques, toques e pressões longas por evento borbulhado (`e.target.closest('.card')`).
3. **Audio Pool com Zero Alocação:**
   - A classe `SoundManager` mantém pools pré-alocados de instâncias `Audio`. Tocar um som recicla o objeto sem requisições de rede adicionais nem pausas de Garbage Collector (GC).
4. **Aceleração por Hardware GPU:**
   - Cartas usam `transform: translateZ(0); will-change: transform; backface-visibility: hidden;` para que movimentos de leque e destaque ocorram nas camadas de composição da GPU.
   - Keyframes de animação contínua foram migrados de `box-shadow` (que força repaints na CPU) para `transform` e `opacity` acelerados.
5. **Batching por `requestAnimationFrame`:**
   - Atualizações de estado do Colyseus são agrupadas por frame via `requestAnimationFrame` para que múltiplos patches de rede na mesma janela de 16ms gerem exatamente um único ciclo de renderização.

---

## 8. Comandos e Execução

### Instalar Dependências:
```bash
npm install
```

### Modo de Desenvolvimento (Cliente e Servidor concorrentes):
```bash
npm run dev
```
- Cliente disponível em: `http://localhost:5173`
- Servidor rodando em: `http://localhost:3001`

### Compilação de Produção do Cliente:
```bash
npm run build
```

### Iniciar Servidor de Produção:
```bash
npm start
```
