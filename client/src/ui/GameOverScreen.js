import { showConfetti } from '../game/AnimationManager.js';
import { SoundManager } from '../audio/SoundManager.js';
import CoinManager from '../game/CoinManager.js';

export class GameOverScreen {
  show(container, state, room, localPlayerId) {
    const soundManager = SoundManager.getInstance();
    const coinManager = CoinManager.getInstance();
    const isLocalHost = state.hostId === localPlayerId;
    const isWinner = state.winnerId === localPlayerId;

    if (isWinner) {
      soundManager.playWinSound();
    } else {
      soundManager.playLoseSound();
    }

    const winner = state.players.get(state.winnerId);

    // Sort players by cardCount ascending (winner = 0 cards first)
    const sortedPlayers = [];
    state.players.forEach(p => sortedPlayers.push(p));
    sortedPlayers.sort((a, b) => a.cardCount - b.cardCount);

    // Calculate reward
    let coinsEarned = 0;
    if (isWinner) {
      coinsEarned = 150;
    } else if (sortedPlayers.length > 1 && sortedPlayers[1]?.id === localPlayerId) {
      coinsEarned = 60;
    } else {
      coinsEarned = 25; // Participation bonus
    }

    coinManager.addCoins(coinsEarned);
    setTimeout(() => soundManager.playCoinSound(), 600);

    const winnerName = winner ? winner.name : 'Jogador';
    const winnerAvatar = winner && winner.avatar
      ? `<img src="${winner.avatar}" class="winner-avatar" alt="${winnerName}">`
      : `<div class="winner-avatar placeholder">${winnerName.charAt(0)}</div>`;

    let rankingsHtml = '';
    sortedPlayers.forEach((p, idx) => {
      const isMe = p.id === localPlayerId;
      rankingsHtml += `
        <tr class="${idx === 0 ? 'winner-row' : ''}">
          <td>${idx === 0 ? '🏆' : '#' + (idx + 1)}</td>
          <td>${p.name} ${isMe ? '(Você)' : ''} ${p.isBot ? '🤖' : ''}</td>
          <td>${p.cardCount}</td>
          <td>${p.score || 0}</td>
        </tr>
      `;
    });

    container.innerHTML = `
      <div class="game-over-overlay">
        <div class="game-over-panel animate-bounce-in">
          <h1 class="winner-title">🎉 VENCEDOR! 🎉</h1>
          ${winnerAvatar}
          <h2 class="winner-name">Parabéns, ${winnerName}!</h2>

          <div class="coins-earned">
            🪙 +${coinsEarned} Moedas Ganhas!
          </div>

          <div class="rankings">
            <h3>Classificação Final</h3>
            <table class="rank-table">
              <thead>
                <tr>
                  <th>Pos.</th>
                  <th>Jogador</th>
                  <th>Cartas</th>
                  <th>Pontos</th>
                </tr>
              </thead>
              <tbody>
                ${rankingsHtml}
              </tbody>
            </table>
          </div>

          <div class="game-over-controls" style="display: flex; flex-direction: column; align-items: center; gap: 0.75rem;">
            ${isLocalHost
              ? '<button id="btn-restart" class="btn-start">Jogar Novamente</button>'
              : '<p class="waiting-text">Aguardando o host reiniciar...</p>'
            }
            <button id="btn-leave-gameover" class="btn-uno-red" style="padding: 0.6rem 1.8rem; font-size: 0.95rem; width: auto; max-width: 220px;">Sair da Sala</button>
          </div>
        </div>
      </div>
    `;

    showConfetti(container);

    const btnLeave = container.querySelector('#btn-leave-gameover');
    if (btnLeave) {
      btnLeave.addEventListener('click', () => {
        soundManager.playTurnSound();
        room.leave();
      });
    }

    if (isLocalHost) {
      const btn = container.querySelector('#btn-restart');
      if (btn) {
        btn.addEventListener('click', () => {
          room.send('restart_game');
        });
      }
    }
  }
}
