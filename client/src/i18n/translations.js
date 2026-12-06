const STORAGE_LANG_KEY = 'uno_lang';
const STORAGE_REDUCED_MOTION_KEY = 'uno_reduced_motion';

export const TRANSLATIONS = {
  pt: {
    // General & Accessibility
    loading: 'Carregando UNO...',
    loading_3d: 'Carregando UNO 3D...',
    creating_room: 'Criando sala...',
    joining_room: 'Entrando na sala {code}...',
    error_loading: 'Erro ao carregar',
    try_again: 'Tentar Novamente',
    back_to_menu: 'Voltar ao Menu',
    close: 'Fechar',
    save: 'Salvar',
    cancel: 'Cancelar',
    understood: 'Entendido',
    attention: 'Atenção',
    you: 'Você',
    player_default: 'Jogador',
    bot_label: 'Bot',
    lang_label: 'PT',
    lang_tooltip: 'Mudar idioma (PT / EN)',
    motion_on: 'Animações: Normais',
    motion_off: 'Animações: Reduzidas',
    motion_tooltip: 'Alternar animações reduzidas (acessibilidade)',

    // Colors & Cards
    color_red: 'Vermelho',
    color_blue: 'Azul',
    color_green: 'Verde',
    color_yellow: 'Amarelo',
    color_wild: 'Coringa',
    card_skip: 'Bloqueio',
    card_reverse: 'Inverter',
    card_draw2: '+2',
    card_wild: 'Coringa',
    card_wild_draw4: '+4',
    card_number: 'Número {val}',

    // Main Menu
    shop_tag: 'Loja',
    shop_title: 'Loja de Baralhos Temáticos',
    leaderboard_btn: 'Ranking',
    leaderboard_title: '🏆 Melhores Jogadores',
    leaderboard_empty: 'Nenhuma partida registrada ainda.',
    leaderboard_wins: '{wins} vitórias',
    create_game: 'Criar Sala',
    or_divider: 'ou',
    code_placeholder: 'C Ó D I G O',
    join_game: 'Entrar',
    edit_name_hint: 'Clique para ver perfil ou alterar nome',
    player_name_title: 'Nome de Jogador',
    player_name_subtitle: 'Escolha como outros jogadores verão você:',
    player_name_placeholder: 'Seu nome...',
    room_not_found_title: 'Sala não encontrada',
    room_not_found_msg: 'Não foi possível conectar à sala "{code}". Verifique o código e tente novamente.',
    room_error_title: 'Ops! Algo deu errado',
    room_error_msg: 'Erro na sala: {msg}',

    // Profile Stats
    stats_wins: 'Vitórias',
    stats_losses: 'Derrotas',
    stats_played: 'Partidas',
    stats_winrate: 'Taxa Vitória',
    stats_streak: 'Melhor Seq.',
    stats_coins: 'Moedas',
    stats_decks: 'Baralhos',
    stats_combo: 'Maior Combo',
    edit_name_btn: '✏️ Nome',

    // Shop & Themes
    back: 'Voltar',
    free: 'Grátis',
    owned: 'Adquirido',
    equipped: 'Equipado ✓',
    equip: 'Equipar',
    buy_for: 'Comprar ({price} 🪙)',
    deck_unlocked: 'Baralho desbloqueado e equipado com sucesso!',
    insufficient_coins: 'Moedas insuficientes! Ganhe mais vencendo partidas.',
    theme_default_name: 'Clássico',
    theme_default_desc: 'O baralho clássico do UNO',
    theme_onepiece_name: 'One Piece',
    theme_onepiece_desc: 'Aventura pirata épica! Sons de batalha e cartas de personagens.',
    theme_naruto_name: 'Naruto',
    theme_naruto_desc: 'Poder ninja! Efeitos de chakra e visual shinobi.',
    theme_rickandmorty_name: 'Rick and Morty',
    theme_rickandmorty_desc: 'Interdimensional! Portais cósmicos e visual sci-fi.',

    // Lobby
    game_code: 'CÓDIGO DA SALA',
    copy_code_hint: 'Clique para copiar o código',
    copy_link_btn: '🔗 Copiar Convite',
    link_copied: 'LINK COPIADO! ✓',
    code_copied: 'COPIADO! ✓',
    share_hint: 'Compartilhe com amigos (2–8 jogadores)',
    room_rules: '⚙️ Regras da Sala',
    configure_tag: '(Configurar)',
    your_deck: 'Seu Baralho:',
    role_host: 'ANFITRIÃO',
    role_ready: 'PRONTO',
    role_waiting: 'AGUARDANDO',
    bot_easy: 'Bot: Fácil 🟢',
    bot_medium: 'Bot: Médio 🟡',
    bot_hard: 'Bot: Difícil 🔴',
    diff_easy: 'Fácil',
    diff_medium: 'Médio',
    diff_hard: 'Difícil',
    add_bot: '+ Adicionar Bot',
    remove_bot: 'Remover Bot',
    start_game: 'Iniciar Partida! 🚀',
    waiting_players: 'Aguardando jogadores... (+Bot)',
    ready_waiting: 'Pronto ✓ (Aguardando outros)',
    get_ready: 'Ficar Pronto!',
    ready_guest: '✓ Pronto (Aguardando anfitrião)',
    ready_btn: 'Estou Pronto!',
    leave_room: 'Sair da Sala',

    // House Rules
    rules_host_desc: 'Ative ou desative regras especiais para a partida:',
    rules_guest_desc: 'Regras configuradas pelo anfitrião:',
    rule_classic: 'Regras Clássicas',
    rule_jumpin_name: '⚡ Jump-In (Corte)',
    rule_jumpin_desc: 'Jogue fora da sua vez se tiver carta idêntica (mesma cor e símbolo).',
    rule_70_name: '🔄 Regra 7 e 0',
    rule_70_desc: 'Carta 7 troca de mão com outro jogador; 0 roda todas as mãos.',
    rule_blitz_name: '⏱️ Modo Blitz (15s)',
    rule_blitz_desc: 'Turnos rápidos de 15 segundos para partidas intensas.',
    rule_team_name: '👥 Modo Duplas (2v2)',
    rule_team_desc: 'Times alternados. Veja as cartas do seu parceiro e envie dicas!',
    rule_draw4_name: '🛡️ Desafio do +4',
    rule_draw4_desc: 'Conteste o +4 caso suspeite que o jogador tinha a cor anterior.',
    save_rules: 'Salvar Regras ✓',

    // In-Game
    bgm_off: '🎵 Música: Off',
    bgm_on: '🎵 Música: On',
    cards_count: '{count} cartas',
    card_count_one: '1 carta',
    your_turn: 'SUA VEZ!',
    active_color: 'Cor atual',
    draw_pile_title: 'Comprar carta',
    drawn_label: 'Comprada:',
    play_btn: '⚡ Jogar',
    pass_btn: '⏭️ Passar',
    sort_label: 'Organizar:',
    sort_default: 'Padrão',
    sort_color: 'Cor 🎨',
    sort_value: 'Valor 🔢',
    reactions_btn: '😀 Reações',
    chat_btn: '💬 Chat',
    chat_title: 'Chat',
    chat_all: 'Todos',
    chat_team: '🔒 Equipa',
    chat_placeholder: 'Escrever mensagem...',
    choose_color: 'Escolha uma cor',
    color_selected: 'Cor selecionada: {color}!',
    cancel_play: '✕ Cancelar Jogada',
    seven_swap_title: '🔄 Regra do 7: Trocar de Mão!',
    seven_swap_desc: 'Escolha um jogador para trocar todas as cartas imediatamente:',
    draw4_challenge_title: '🎭 Desafiar o +4?',
    draw4_challenge_desc: '<strong>{name}</strong> jogou um <strong>+4</strong> contra você! Se achar que foi blefe, desafie!',
    draw4_challenge_warn: '⚠️ Se o +4 for legítimo, você compra <strong>{penalty} cartas</strong> em vez de {stack}.',
    draw4_challenge_btn: '🎭 Desafiar!',
    draw4_accept_btn: '😔 Aceitar +{stack}',
    jump_in_btn: '⚡ CORTAR VEZ COM {card}!',
    stack_play_one: '⚡ Jogar 1 Carta <span class="stack-btn-hint">(+ toque em outra para somar)</span>',
    stack_need_match: '⚡ Selecione outra carta de mesmo símbolo',
    stack_play_multi: '⚡ Jogar <strong>{count} Cartas</strong>',
    teammate_partner: '🤝 SEU PARCEIRO (TIME {team})',
    teammate_team: 'TIME {team}',
    teammate_hint: '💡 Toque numa carta para dar dica',
    no_uno_alert: '🚨 SEM UNO!',
    next_player_tag: '⏭ Próximo',
    reconnecting: 'Reconectando à partida...',

    // Game Over
    team_win_title: '🎉 DUPLA CAMPEÃ! 🎉',
    match_end_title: '🏁 FIM DE PARTIDA 🏁',
    you_win_title: '🎉 VOCÊ VENCEU! 🎉',
    winner_title: '🎉 VENCEDOR! 🎉',
    team_win_sub: 'Parabéns! Sua dupla (Time {team}) conquistou a vitória!',
    team_lose_sub: 'A Equipe {team} levou a vitória desta vez!',
    you_win_sub: 'Parabéns pela sua grande vitória!',
    winner_sub: 'Parabéns, {name}!',
    coins_earned: '🪙 +{coins} Moedas Ganhas!',
    final_ranking: 'Classificação Final',
    col_pos: 'Pos.',
    col_player: 'Jogador',
    col_cards: 'Cartas',
    col_played: 'Jogadas',
    col_score: 'Pontos',
    play_again: 'Jogar Novamente',
    back_to_lobby: 'Voltar ao Lobby',
    waiting_host_restart: 'Aguardando o anfitrião reiniciar...',
    individual_bonus: '⚡ Bônus Individual',

    // Audio Settings
    audio_settings_btn: '🔊 Som',
    audio_settings_title: '🔊 Configurações de Áudio',
    audio_master: 'Volume Geral',
    audio_music: 'Música Ambiente',
    audio_sfx: 'Efeitos das Cartas (SFX)',
    audio_ui: 'Sons da Interface (UI)',
    audio_mute_all: 'Silenciar Tudo',
    audio_unmute_all: 'Áudio Ativo',
    audio_preview_hint: 'Ajuste os controlos para pré-visualizar o volume.',
  },

  en: {
    loading: 'Loading UNO...',
    loading_3d: 'Loading UNO 3D...',
    creating_room: 'Creating room...',
    joining_room: 'Joining room {code}...',
    error_loading: 'Failed to load',
    try_again: 'Try Again',
    back_to_menu: 'Back to Menu',
    close: 'Close',
    save: 'Save',
    cancel: 'Cancel',
    understood: 'Got it',
    attention: 'Notice',
    you: 'You',
    player_default: 'Player',
    bot_label: 'Bot',
    lang_label: 'EN',
    lang_tooltip: 'Switch language (PT / EN)',
    motion_on: 'Animations: Normal',
    motion_off: 'Animations: Reduced',
    motion_tooltip: 'Toggle reduced motion (accessibility)',

    color_red: 'Red',
    color_blue: 'Blue',
    color_green: 'Green',
    color_yellow: 'Yellow',
    color_wild: 'Wild',
    card_skip: 'Skip',
    card_reverse: 'Reverse',
    card_draw2: '+2',
    card_wild: 'Wild',
    card_wild_draw4: '+4',
    card_number: 'Number {val}',

    shop_tag: 'Shop',
    shop_title: 'Deck Theme Shop',
    leaderboard_btn: 'Leaderboard',
    leaderboard_title: '🏆 Top Players',
    leaderboard_empty: 'No matches recorded yet.',
    leaderboard_wins: '{wins} wins',
    create_game: 'Create Room',
    or_divider: 'or',
    code_placeholder: 'C O D E',
    join_game: 'Join',
    edit_name_hint: 'Click to view profile or rename',
    player_name_title: 'Player Name',
    player_name_subtitle: 'Choose how other players see you:',
    player_name_placeholder: 'Your name...',
    room_not_found_title: 'Room not found',
    room_not_found_msg: 'Could not connect to room "{code}". Check the code and try again.',
    room_error_title: 'Oops! Something went wrong',
    room_error_msg: 'Room error: {msg}',

    stats_wins: 'Wins',
    stats_losses: 'Losses',
    stats_played: 'Matches',
    stats_winrate: 'Win Rate',
    stats_streak: 'Best Streak',
    stats_coins: 'Coins',
    stats_decks: 'Decks',
    stats_combo: 'Best Combo',
    edit_name_btn: '✏️ Name',

    back: 'Back',
    free: 'Free',
    owned: 'Owned',
    equipped: 'Equipped ✓',
    equip: 'Equip',
    buy_for: 'Buy ({price} 🪙)',
    deck_unlocked: 'Deck unlocked and equipped!',
    insufficient_coins: 'Not enough coins! Win matches to earn more.',
    theme_default_name: 'Classic',
    theme_default_desc: 'The classic UNO deck',
    theme_onepiece_name: 'One Piece',
    theme_onepiece_desc: 'Epic pirate adventure! Battle SFX and character cards.',
    theme_naruto_name: 'Naruto',
    theme_naruto_desc: 'Ninja power! Chakra effects and shinobi card styling.',
    theme_rickandmorty_name: 'Rick and Morty',
    theme_rickandmorty_desc: 'Interdimensional! Cosmic portals and sci-fi styling.',

    game_code: 'ROOM CODE',
    copy_code_hint: 'Click to copy room code',
    copy_link_btn: '🔗 Copy Invite',
    link_copied: 'LINK COPIED! ✓',
    code_copied: 'COPIED! ✓',
    share_hint: 'Share with friends (2–8 players)',
    room_rules: '⚙️ Room Rules',
    configure_tag: '(Configure)',
    your_deck: 'Your Deck:',
    role_host: 'HOST',
    role_ready: 'READY',
    role_waiting: 'WAITING',
    bot_easy: 'Bot: Easy 🟢',
    bot_medium: 'Bot: Medium 🟡',
    bot_hard: 'Bot: Hard 🔴',
    diff_easy: 'Easy',
    diff_medium: 'Medium',
    diff_hard: 'Hard',
    add_bot: '+ Add Bot',
    remove_bot: 'Remove Bot',
    start_game: 'Start Game! 🚀',
    waiting_players: 'Waiting for players... (+Bot)',
    ready_waiting: 'Ready ✓ (Waiting others)',
    get_ready: 'Ready Up!',
    ready_guest: '✓ Ready (Waiting host)',
    ready_btn: 'Ready!',
    leave_room: 'Leave Room',

    rules_host_desc: 'Enable or disable house rules for this match:',
    rules_guest_desc: 'House rules configured by the host:',
    rule_classic: 'Classic Rules',
    rule_jumpin_name: '⚡ Jump-In',
    rule_jumpin_desc: 'Play out of turn with an identical card (same color & symbol).',
    rule_70_name: '🔄 7-0 Rule',
    rule_70_desc: 'Playing 7 swaps hands with any player; 0 rotates all hands.',
    rule_blitz_name: '⏱️ Blitz Timer (15s)',
    rule_blitz_desc: 'Fast-paced 15-second turns for intense matches.',
    rule_team_name: '👥 Team Mode (2v2)',
    rule_team_desc: 'Alternating teams. See your partner’s hand and send hints!',
    rule_draw4_name: '🛡️ Draw 4 Challenge',
    rule_draw4_desc: 'Challenge a +4 if you suspect the player held the previous color.',
    save_rules: 'Save Rules ✓',

    bgm_off: '🎵 Music: Off',
    bgm_on: '🎵 Music: On',
    cards_count: '{count} cards',
    card_count_one: '1 card',
    your_turn: 'YOUR TURN!',
    active_color: 'Active color',
    draw_pile_title: 'Draw card',
    drawn_label: 'Drawn:',
    play_btn: '⚡ Play',
    pass_btn: '⏭️ Pass',
    sort_label: 'Sort:',
    sort_default: 'Default',
    sort_color: 'Color 🎨',
    sort_value: 'Value 🔢',
    reactions_btn: '😀 Emotes',
    chat_btn: '💬 Chat',
    chat_title: 'Chat',
    chat_all: 'All',
    chat_team: '🔒 Team',
    chat_placeholder: 'Type a message...',
    choose_color: 'Choose a color',
    color_selected: 'Color selected: {color}!',
    cancel_play: '✕ Cancel Play',
    seven_swap_title: '🔄 Rule 7: Swap Hands!',
    seven_swap_desc: 'Choose a player to swap your entire hand with immediately:',
    draw4_challenge_title: '🎭 Challenge +4?',
    draw4_challenge_desc: '<strong>{name}</strong> played a <strong>+4</strong> against you! Suspect a bluff?',
    draw4_challenge_warn: '⚠️ If the +4 was legal, you draw <strong>{penalty} cards</strong> instead of {stack}.',
    draw4_challenge_btn: '🎭 Challenge!',
    draw4_accept_btn: '😔 Accept +{stack}',
    jump_in_btn: '⚡ JUMP IN WITH {card}!',
    stack_play_one: '⚡ Play 1 Card <span class="stack-btn-hint">(+ tap matching to stack)</span>',
    stack_need_match: '⚡ Select another card with the same symbol',
    stack_play_multi: '⚡ Play <strong>{count} Cards</strong>',
    teammate_partner: '🤝 YOUR PARTNER (TEAM {team})',
    teammate_team: 'TEAM {team}',
    teammate_hint: '💡 Tap a card to suggest',
    no_uno_alert: '🚨 NO UNO!',
    next_player_tag: '⏭ Next',
    reconnecting: 'Reconnecting to match...',

    team_win_title: '🎉 TEAM VICTORY! 🎉',
    match_end_title: '🏁 MATCH OVER 🏁',
    you_win_title: '🎉 YOU WON! 🎉',
    winner_title: '🎉 WINNER! 🎉',
    team_win_sub: 'Congrats! Your team (Team {team}) won the match!',
    team_lose_sub: 'Team {team} took the victory this time!',
    you_win_sub: 'Congrats on your great victory!',
    winner_sub: 'Congratulations, {name}!',
    coins_earned: '🪙 +{coins} Coins Earned!',
    final_ranking: 'Final Standings',
    col_pos: 'Pos.',
    col_player: 'Player',
    col_cards: 'Cards',
    col_played: 'Played',
    col_score: 'Score',
    play_again: 'Play Again',
    back_to_lobby: 'Back to Lobby',
    waiting_host_restart: 'Waiting for host to restart...',
    individual_bonus: '⚡ Individual Bonus',

    // Audio Settings
    audio_settings_btn: '🔊 Sound',
    audio_settings_title: '🔊 Audio Settings',
    audio_master: 'Master Volume',
    audio_music: 'Background Music',
    audio_sfx: 'Card Effects (SFX)',
    audio_ui: 'Interface Sounds (UI)',
    audio_mute_all: 'Mute All',
    audio_unmute_all: 'Audio Enabled',
    audio_preview_hint: 'Adjust sliders to preview each volume level.',
  },
};

let currentLang = localStorage.getItem(STORAGE_LANG_KEY) || 'pt';
if (!TRANSLATIONS[currentLang]) currentLang = 'pt';

let reducedMotion =
  localStorage.getItem(STORAGE_REDUCED_MOTION_KEY) !== null
    ? localStorage.getItem(STORAGE_REDUCED_MOTION_KEY) === 'true'
    : Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

export function applyAccessibilityClasses() {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentLang === 'en' ? 'en' : 'pt-BR';
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
  }
}

export function getLanguage() {
  return currentLang;
}

export function setLanguage(lang) {
  if (!TRANSLATIONS[lang]) return;
  currentLang = lang;
  localStorage.setItem(STORAGE_LANG_KEY, lang);
  applyAccessibilityClasses();
}

export function toggleLanguage() {
  setLanguage(currentLang === 'pt' ? 'en' : 'pt');
  return currentLang;
}

export function isReducedMotion() {
  return reducedMotion;
}

export function setReducedMotion(enabled) {
  reducedMotion = Boolean(enabled);
  localStorage.setItem(STORAGE_REDUCED_MOTION_KEY, reducedMotion ? 'true' : 'false');
  applyAccessibilityClasses();
}

export function toggleReducedMotion() {
  setReducedMotion(!reducedMotion);
  return reducedMotion;
}

export function t(key, params = {}) {
  const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.pt;
  let str = dict[key] ?? TRANSLATIONS.pt[key] ?? key;
  for (const [k, v] of Object.entries(params)) {
    str = str.replaceAll(`{${k}}`, String(v));
  }
  return str;
}

export function getColorLabel(color) {
  return t(`color_${color}`) || color;
}

export function getCardDisplayName(card) {
  if (!card) return '';
  switch (card.value) {
    case 'skip':
      return t('card_skip');
    case 'reverse':
      return t('card_reverse');
    case 'draw2':
      return t('card_draw2');
    case 'wild':
      return t('card_wild');
    case 'wild_draw4':
      return t('card_wild_draw4');
    default:
      return t('card_number', { val: card.value });
  }
}

applyAccessibilityClasses();
