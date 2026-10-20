import { showConfetti } from '../game/AnimationManager.js';
import { SoundManager } from '../audio/SoundManager.js';
import CoinManager from '../game/CoinManager.js';

export class GameOverScreen {
  show(container, state, room, localPlayerId) {
    const soundManager = SoundManager.getInstance();
    const coinManager = CoinManager.getInstance();
    const isLocalHost = state.hostId === localPlayerId;
    const isTeamMode = Boolean(state.houseRules?.teamMode);
    const winningTeam = state.winningTeam;
    const localPlayer = state.players.get(localPlayerId);
    const winner = state.players.get(state.winnerId);

    // In team mode, both partners in the winning team are winners!
    const isTeamWinner = isTeamMode && localPlayer?.teamId && winningTeam && (localPlayer.teamId === winningTeam);
    const isSoloWinner = !isTeamMode && (state.winnerId === localPlayerId);
    const hasWon = isTeamWinner || isSoloWinner;

    if (hasWon) {
      soundManager.playWinSound();
    } else {
      soundManager.playLoseSound();
    }

    // Sort players by cardCount ascending (winner = 0 cards first)
    const sortedPlayers = [];
    state.players.forEach(p => sortedPlayers.push(p));
    sortedPlayers.sort((a, b) => a.cardCount - b.cardCount);

    // Calculate rewards: Team/Placement base + Individual performance bonuses
    let baseCoins = 0;
    let baseLabel = '';
    if (isTeamMode) {
      if (isTeamWinner) {
        baseCoins = 150;
        baseLabel = `Vitória da Dupla (Time ${winningTeam})`;
      } else {
        baseCoins = 40;
        baseLabel = `Participação em Dupla (Time ${localPlayer?.teamId || 'A'})`;
      }
    } else {
      if (isSoloWinner) {
        baseCoins = 150;
        baseLabel = '1º Lugar (Vitória)';
      } else if (sortedPlayers.length > 1 && sortedPlayers[1]?.id === localPlayerId) {
        baseCoins = 60;
        baseLabel = '2º Lugar';
      } else {
        baseCoins = 30;
        baseLabel = 'Participação';
      }
    }

    // Individual performance bonus
    let individualBonus = 0;
    const scoreBonus = Math.min(25, Math.floor((localPlayer?.score || 0) / 10));
    if (scoreBonus > 0) individualBonus += scoreBonus;
    if (!hasWon && localPlayer && localPlayer.cardCount <= 2) individualBonus += 15;

    const totalCoins = baseCoins + individualBonus;
    coinManager.addCoins(totalCoins);
    setTimeout(() => soundManager.playCoinSound(), 600);

    const winnerName = winner ? winner.name : 'Jogador';
    const winnerAvatar = winner && winner.avatar
      ? `<img src="${winner.avatar}" class="winner-avatar" alt="${winnerName}">`
      : `<div class="winner-avatar placeholder">${winnerName.charAt(0)}</div>`;

    const titleText = isTeamMode
      ? (isTeamWinner ? '🎉 DUPLA CAMPEÃ! 🎉' : '🏁 FIM DE PARTIDA 🏁')
      : (isSoloWinner ? '🎉 VOCÊ VENCEU! 🎉' : '🎉 VENCEDOR! 🎉');

    const subtitleText = isTeamMode
      ? (isTeamWinner ? `Parabéns! Sua dupla (Time ${winningTeam}) conquistou a vitória!` : `A Equipe ${winningTeam || ''} levou a vitória desta vez!`)
      : (isSoloWinner ? 'Parabéns pela sua grande vitória!' : `Parabéns, ${winnerName}!`);

    let rankingsHtml = '';
    sortedPlayers.forEach((p, idx) => {
      const isMe = p.id === localPlayerId;
      const teamBadge = isTeamMode && p.teamId
        ? `<span style="font-size: 0.65rem; padding: 1px 5px; border-radius: 6px; background: ${p.teamId === 'A' ? '#2563EB' : '#DC2626'}; color: #fff; margin-left: 4px; font-weight: 800;">Time ${p.teamId}</span>`
        : '';
      rankingsHtml += `
        <tr class="${(isTeamMode && p.teamId === winningTeam) || (!isTeamMode && idx === 0) ? 'winner-row' : ''}">
          <td>${idx === 0 ? '🏆' : '#' + (idx + 1)}</td>
          <td>${p.name} ${teamBadge} ${isMe ? '(Você)' : ''} ${p.isBot ? '🤖' : ''}</td>
          <td>${p.cardCount}</td>
          <td>${p.score || 0}</td>
        </tr>
      `;
    });

    container.innerHTML = `
      <div class="game-over-overlay">
        <div class="game-over-panel animate-bounce-in">
          <h1 class="winner-title">${titleText}</h1>
          ${winnerAvatar}
          <h2 class="winner-name">${subtitleText}</h2>

          <div class="coins-earned">
            🪙 +${totalCoins} Moedas Ganhas!
          </div>
          <div style="font-size: 0.8rem; color: #8C6839; margin-top: -0.4rem; margin-bottom: 0.8rem; font-weight: 700;">
            🤝 ${baseLabel}: <strong>+${baseCoins}</strong> ${individualBonus > 0 ? `| ⚡ Bônus Individual: <strong>+${individualBonus}</strong>` : ''}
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
