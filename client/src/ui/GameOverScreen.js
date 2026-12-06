import { showConfetti } from '../game/AnimationManager.js';
import { SoundManager } from '../audio/SoundManager.js';
import CoinManager from '../game/CoinManager.js';
import { t, isReducedMotion } from '../i18n/translations.js';

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}

export class GameOverScreen {
  constructor() {
    this.container = null;
    this.state = null;
    this.room = null;
    this.localPlayerId = null;
    this._rewardTimer = null;
  }

  destroy() {
    if (this._rewardTimer) {
      clearTimeout(this._rewardTimer);
      this._rewardTimer = null;
    }
    if (this.container) {
      this.container.querySelectorAll('.confetti').forEach((c) => c.remove());
    }
  }

  updateRewards(rewards) {
    if (!this.container || !rewards) return;
    const coinsEl = this.container.querySelector('#gameover-coins-earned');
    const breakdownEl = this.container.querySelector('#gameover-coins-breakdown');
    if (coinsEl) {
      coinsEl.textContent = t('coins_earned', { coins: rewards.totalCoins });
    }
    if (breakdownEl) {
      breakdownEl.innerHTML = `${this._baseLabel || ''}: <strong>+${rewards.baseCoins}</strong>${
        rewards.individualBonus > 0
          ? ` | ${t('individual_bonus')}: <strong>+${rewards.individualBonus}</strong>`
          : ''
      }`;
    }
  }

  show(container, state, room, localPlayerId, serverRewards = null) {
    this.container = container;
    this.state = state;
    this.room = room;
    this.localPlayerId = localPlayerId;

    const soundManager = SoundManager.getInstance();
    const coinManager = CoinManager.getInstance();
    const isLocalHost = state.hostId === localPlayerId;
    const isTeamMode = Boolean(state.houseRules?.teamMode);
    const winningTeam = state.winningTeam;
    const localPlayer = state.players.get(localPlayerId);
    const winner = state.players.get(state.winnerId);

    const isTeamWinner =
      isTeamMode && localPlayer?.teamId && winningTeam && localPlayer.teamId === winningTeam;
    const isSoloWinner = !isTeamMode && state.winnerId === localPlayerId;
    const hasWon = isTeamWinner || isSoloWinner;
    soundManager.setMusicScene(hasWon ? 'victory' : 'defeat');

    if (hasWon) {
      soundManager.playWinSound();
    } else {
      soundManager.playLoseSound();
    }

    const sortedPlayers = [];
    state.players.forEach((p) => sortedPlayers.push(p));
    sortedPlayers.sort((a, b) => a.cardCount - b.cardCount);

    let baseCoins = 0;
    let baseLabel = '';
    if (isTeamMode) {
      if (isTeamWinner) {
        baseCoins = 150;
        baseLabel = t('teammate_team', { team: winningTeam });
      } else {
        baseCoins = 40;
        baseLabel = t('teammate_team', { team: localPlayer?.teamId || 'A' });
      }
    } else if (isSoloWinner) {
      baseCoins = 150;
      baseLabel = '1º';
    } else if (sortedPlayers.length > 1 && sortedPlayers[1]?.id === localPlayerId) {
      baseCoins = 60;
      baseLabel = '2º';
    } else {
      baseCoins = 30;
      baseLabel = t('col_pos');
    }
    this._baseLabel = baseLabel;

    // Use authoritative server rewards if received, otherwise display matching calculation while syncing
    const cardBonus = Math.min(25, (localPlayer?.cardsPlayed || 0) * 2);
    const stackBonus = (localPlayer?.biggestStack || 0) >= 2 ? localPlayer.biggestStack * 5 : 0;
    const unoBonus = (localPlayer?.unoCalls || 0) > 0 ? 15 : 0;
    const estimatedBonus = cardBonus + stackBonus + unoBonus;

    const totalCoins = serverRewards ? serverRewards.totalCoins : baseCoins + estimatedBonus;
    const displayBase = serverRewards ? serverRewards.baseCoins : baseCoins;
    const displayBonus = serverRewards ? serverRewards.individualBonus : estimatedBonus;

    if (!serverRewards) {
      coinManager.applyServerRewards(null, totalCoins);
    }

    this._rewardTimer = setTimeout(() => soundManager.playCoinSound(), 550);

    const winnerName = winner ? winner.name : t('player_default');
    const winnerAvatar =
      winner && winner.avatar
        ? `<img src="${escapeHtml(winner.avatar)}" class="winner-avatar" alt="${escapeHtml(winnerName)}">`
        : `<div class="winner-avatar placeholder">${escapeHtml(winnerName.charAt(0).toUpperCase())}</div>`;

    const titleText = isTeamMode
      ? isTeamWinner
        ? t('team_win_title')
        : t('match_end_title')
      : isSoloWinner
        ? t('you_win_title')
        : t('winner_title');

    const subtitleText = isTeamMode
      ? isTeamWinner
        ? t('team_win_sub', { team: winningTeam })
        : t('team_lose_sub', { team: winningTeam || '' })
      : isSoloWinner
        ? t('you_win_sub')
        : t('winner_sub', { name: escapeHtml(winnerName) });

    let rankingsHtml = '';
    sortedPlayers.forEach((p, idx) => {
      const isMe = p.id === localPlayerId;
      const isRowWinner = isTeamMode ? p.teamId === winningTeam : idx === 0;
      const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
      const teamBadge =
        isTeamMode && p.teamId
          ? `<span class="gameover-team-badge team-${p.teamId.toLowerCase()}">${t('teammate_team', { team: p.teamId })}</span>`
          : '';
      rankingsHtml += `
        <tr class="${isRowWinner ? 'winner-row' : ''} ${isMe ? 'me-row' : ''}">
          <td>${medal}</td>
          <td class="rank-player-cell">
            <span>${escapeHtml(p.name)}</span>
            ${teamBadge}
            ${isMe ? `<span class="you-text">(${t('you')})</span>` : ''}
            ${p.isBot ? '🤖' : ''}
          </td>
          <td>${p.cardCount}</td>
          <td>${p.cardsPlayed || 0}</td>
          <td>${p.score || 0}</td>
        </tr>
      `;
    });

    container.className = 'uno-menu-screen';
    container.innerHTML = `
      <div class="felt-corner-card top-left"></div>
      <div class="felt-corner-card top-right"></div>
      <div class="felt-corner-card bottom-left"></div>
      <div class="felt-corner-card bottom-right"></div>

      <div class="game-over-overlay">
        <div class="game-over-panel animate-bounce-in">
          <div class="uno-pill-badge">UNO</div>
          <h1 class="winner-title ${hasWon ? 'is-victory' : ''}">${titleText}</h1>
          ${winnerAvatar}
          <h2 class="winner-name">${subtitleText}</h2>

          <div class="coins-earned" id="gameover-coins-earned">
            ${t('coins_earned', { coins: totalCoins })}
          </div>
          <div class="coins-breakdown" id="gameover-coins-breakdown">
            ${escapeHtml(baseLabel)}: <strong>+${displayBase}</strong>${
              displayBonus > 0 ? ` | ${t('individual_bonus')}: <strong>+${displayBonus}</strong>` : ''
            }
          </div>

          <div class="rankings">
            <h3>${t('final_ranking')}</h3>
            <div class="rank-table-wrap">
              <table class="rank-table">
                <thead>
                  <tr>
                    <th>${t('col_pos')}</th>
                    <th>${t('col_player')}</th>
                    <th>${t('col_cards')}</th>
                    <th>${t('col_played')}</th>
                    <th>${t('col_score')}</th>
                  </tr>
                </thead>
                <tbody>
                  ${rankingsHtml}
                </tbody>
              </table>
            </div>
          </div>

          <div class="game-over-controls">
            ${
              isLocalHost
                ? `
                  <button id="btn-restart" class="btn-uno-green">${t('play_again')}</button>
                  <button id="btn-return-lobby" class="btn-uno-blue">${t('back_to_lobby')}</button>
                `
                : `<p class="waiting-text">${t('waiting_host_restart')}</p>`
            }
            <button id="btn-leave-gameover" class="btn-uno-red btn-gameover-leave">${t('leave_room')}</button>
          </div>
        </div>
      </div>
    `;

    if (!isReducedMotion()) {
      showConfetti(container);
    }

    const btnLeave = container.querySelector('#btn-leave-gameover');
    if (btnLeave) {
      btnLeave.addEventListener('click', () => {
        soundManager.playTurnSound();
        sessionStorage.removeItem('uno_reconnection_token');
        room.leave(true);
      });
    }

    if (isLocalHost) {
      const btnRestart = container.querySelector('#btn-restart');
      if (btnRestart) {
        btnRestart.addEventListener('click', () => {
          soundManager.playUnoSound();
          room.send('restart_game');
        });
      }

      const btnLobby = container.querySelector('#btn-return-lobby');
      if (btnLobby) {
        btnLobby.addEventListener('click', () => {
          soundManager.playTurnSound();
          room.send('return_to_lobby');
        });
      }
    }
  }
}
