# 🎴 UNO - Discord Activity

Jogo de cartas UNO multiplayer como Discord Activity. Jogue com amigos diretamente no Discord!

## ✨ Funcionalidades

- 🎮 **Multiplayer em tempo real** - 2 a 8 jogadores
- 🤖 **Bots com IA** - 3 níveis de dificuldade (Fácil, Médio, Difícil)
- 📦 **Stacking** - Empilhe +2 em cima de +2, e +4 em cima de +2
- 🎨 **Design CSS puro** - Cartas renderizadas sem imagens
- 🎵 **Efeitos sonoros** - Sons gerados via Web Audio API
- ✨ **Animações** - Transições e efeitos visuais fluidos
- 🌐 **Interface PT-BR** - Totalmente("entre "aspas"") em português

## 🚀 Como Configurar

### 1. Discord Developer Portal

1. Acesse [discord.com/developers/applications](https://discord.com/developers/applications)
2. Crie uma nova aplicação
3. Em **Activities**, habilite as Activities
4. Configure os **URL Mappings**:
   - `/` → URL do seu servidor (ou tunnel)
5. Copie o **Client ID** e **Client Secret**

### 2. Configuração do Projeto

```bash
# Clone e acesse o projeto
cd Uno

# Copie o .env
cp .env.example .env

# Edite o .env com suas credenciais Discord
# VITE_DISCORD_CLIENT_ID=seu_client_id
# DISCORD_CLIENT_SECRET=seu_client_secret

# Instale as dependências
npm install

# Rode em modo desenvolvimento
npm run dev
```

### 3. Tunnel para Desenvolvimento

```bash
# Em outro terminal, crie um tunnel
npx cloudflared tunnel --url http://localhost:5173
```

Use a URL gerada no URL Mapping do Discord Developer Portal.

### 4. Testar

1. No Discord Desktop, abra um canal de voz
2. Clique em **Activities** (ícone de foguete)
3. Selecione seu app

## 🏗️ Arquitetura

```
Uno/
├── client/                  # Frontend (Vite)
│   ├── src/
│   │   ├── main.js          # Entry point + Discord SDK
│   │   ├── game/            # Renderizadores do jogo
│   │   ├── ui/              # Componentes de UI
│   │   ├── network/         # Conexão Colyseus
│   │   ├── audio/           # Efeitos sonoros
│   │   └── styles/          # CSS (cartas, mesa, lobby)
│   └── index.html
│
├── server/                  # Backend (Express + Colyseus)
│   └── src/
│       ├── index.js         # Servidor Express + Colyseus
│       ├── rooms/           # Sala do jogo (UnoRoom)
│       ├── game/            # Lógica do UNO (engine, deck, bot)
│       └── schema/          # Estado do jogo (Colyseus Schema)
│
└── package.json             # Monorepo com workspaces
```

## 🎯 Regras do Jogo

- Cada jogador recebe 7 cartas
- Jogue cartas da mesma cor ou mesmo número/símbolo
- Cartas especiais: **Pular** (⊘), **Inverter** (⟲), **+2**
- Cartas coringa: **Trocar cor** (★), **+4**
- **Stacking**: +2 em cima de +2, +4 em cima de +2/+4
- Quando tiver 1 carta, grite **UNO!** (ou leve +2 de penalidade)
- Vence quem ficar sem cartas primeiro!

## 🛠️ Tecnologias

- **Frontend**: Vite + Vanilla JS + CSS
- **Backend**: Express + Colyseus
- **SDK**: Discord Embedded App SDK
- **Áudio**: Web Audio API
