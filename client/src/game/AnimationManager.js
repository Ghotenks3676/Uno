import CoinManager from '../game/CoinManager.js';
import { getTheme } from '../game/DeckThemes.js';
import { createCardElement } from './CardRenderer.js';
import { isReducedMotion, t, getColorLabel } from '../i18n/translations.js';

// ---- Particle system for theme effects ----
export function spawnParticles(container, colors, count = 12, style = 'default', originX = null, originY = null) {
    if (!container || isReducedMotion()) return;
    const themeId = CoinManager.getInstance().getEquippedDeck();
    const theme = getTheme(themeId);
    const particleColors = colors || theme.particleColors || ['#ED1C24', '#0956BF', '#379711', '#ECD407'];

    const rect = container.getBoundingClientRect();
    const cx = originX !== null ? originX : rect.width / 2;
    const cy = originY !== null ? originY : rect.height / 2;
    const actualCount = Math.min(count, 12);

    for (let i = 0; i < actualCount; i++) {
        const p = document.createElement('div');
        const size = 5 + Math.random() * 6;
        p.style.cssText = `
            position: absolute;
            width: ${size}px;
            height: ${size}px;
            background: ${particleColors[Math.floor(Math.random() * particleColors.length)]};
            border-radius: ${style === 'portal' ? '50%' : '3px'};
            pointer-events: none;
            z-index: 999;
            left: ${cx}px;
            top: ${cy}px;
            box-shadow: 0 0 6px ${particleColors[0]};
            transform: translate3d(-50%, -50%, 0) scale(0);
            will-change: transform, opacity;
        `;

        const angle = (Math.PI * 2 * i) / actualCount + (Math.random() - 0.5) * 0.5;
        const dist = 60 + Math.random() * 80;
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist;
        const duration = 450 + Math.random() * 300;

        p.animate([
            { transform: 'translate3d(-50%, -50%, 0) scale(0) rotate(0deg)', opacity: 1 },
            { transform: `translate3d(calc(-50% + ${dx}px), calc(-50% + ${dy}px), 0) scale(${style === 'portal' ? 1.5 : 1}) rotate(${Math.random() * 360}deg)`, opacity: 0 }
        ], { duration, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' });

        container.appendChild(p);
        setTimeout(() => p.remove(), duration);
    }
}

// ---- Realistic 3D Card Flight to Center ----
export function flyCardToCenter({ startRect, card, cards, container, onLand, duration = 520 }) {
    return new Promise(resolve => {
        if (!container || !startRect || isReducedMotion()) {
            if (onLand) onLand();
            return resolve();
        }

        const targetEl = container.querySelector('#discard-pile') || container.querySelector('.discard-pile');
        if (!targetEl) {
            if (onLand) onLand();
            return resolve();
        }

        const targetRect = targetEl.getBoundingClientRect();
        const cardsToFly = cards && cards.length > 0 ? cards : [card];
        const clones = [];

        cardsToFly.forEach((c, idx) => {
            const clone = createCardElement(c);
            clone.classList.add('flying-card-3d');
            clone.style.position = 'fixed';
            clone.style.left = `${startRect.left + idx * 8}px`;
            clone.style.top = `${startRect.top - idx * 6}px`;
            clone.style.width = `${startRect.width || 85}px`;
            clone.style.height = `${startRect.height || 125}px`;
            clone.style.zIndex = `${9990 + idx}`;
            clone.style.pointerEvents = 'none';
            clone.style.transformOrigin = 'center center';
            clone.style.boxShadow = '0 16px 36px rgba(0,0,0,0.65), 0 0 25px rgba(255,255,255,0.45)';

            document.body.appendChild(clone);
            clones.push(clone);

            const deltaX = (targetRect.left + targetRect.width / 2) - (startRect.left + startRect.width / 2);
            const deltaY = (targetRect.top + targetRect.height / 2) - (startRect.top + startRect.height / 2);
            const randomRot = (Math.random() - 0.5) * 25;
            const staggerDelay = idx * 60;

            const animation = clone.animate([
                {
                    transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)',
                    opacity: 1
                },
                {
                    transform: `translate3d(${deltaX * 0.48}px, ${deltaY * 0.4 - 75}px, 80px) scale(1.18) rotate(${randomRot * 0.5}deg)`,
                    opacity: 1,
                    offset: 0.52
                },
                {
                    transform: `translate3d(${deltaX}px, ${deltaY}px, 0) scale(1) rotate(${randomRot}deg)`,
                    opacity: 1
                }
            ], {
                duration: duration + staggerDelay,
                delay: staggerDelay,
                easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
                fill: 'forwards'
            });

            if (idx === cardsToFly.length - 1) {
                animation.onfinish = () => {
                    clones.forEach(cl => cl.remove());

                    // Table bump effect
                    const table = container.querySelector('#game-table') || container;
                    table.classList.remove('table-bump');
                    requestAnimationFrame(() => {
                        table.classList.add('table-bump');
                    });

                    // Landing particles
                    const themeId = CoinManager.getInstance().getEquippedDeck();
                    const theme = getTheme(themeId);
                    spawnParticles(
                        container,
                        theme.particleColors,
                        16,
                        themeId === 'rickandmorty' ? 'portal' : 'default',
                        targetRect.left + targetRect.width / 2,
                        targetRect.top + targetRect.height / 2
                    );

                    if (onLand) onLand();
                    resolve();
                };
            }
        });
    });
}

// ---- Clear Card Played Showcase Banner ----
export function showCardPlayedBanner(container, playerName, avatarUrl, card, count = 1) {
    if (!container || !card) return;

    // Remove any previous showcase banner
    const existing = container.querySelector('.card-played-showcase');
    if (existing) existing.remove();

    const banner = document.createElement('div');
    banner.className = 'card-played-showcase animate-bounce-in';

    const colorNames = {
        red: 'Vermelho',
        blue: 'Azul',
        green: 'Verde',
        yellow: 'Amarelo',
        wild: 'Coringa'
    };
    const colorLabel = colorNames[card.color] || '';
    const symbolMap = {
        skip: '⊘ Bloqueio',
        reverse: '⟲ Inversão',
        draw2: '+2 Comprar 2',
        wild: '★ Coringa',
        wild_draw4: '+4 Coringa Compra 4'
    };
    const valueLabel = symbolMap[card.value] || `Número ${card.value}`;

    const countText = count > 1 ? `<span class="showcase-count">${count}x</span>` : '';
    const avatarImg = avatarUrl
        ? `<img src="${avatarUrl}" class="showcase-avatar" alt="${playerName}">`
        : `<div class="showcase-avatar placeholder">${(playerName || 'J').charAt(0)}</div>`;

    banner.innerHTML = `
        ${avatarImg}
        <div class="showcase-info">
            <span class="showcase-player">${playerName}</span>
            <span class="showcase-action">jogou ${countText} <strong>${valueLabel}</strong> ${card.color !== 'wild' ? `(${colorLabel})` : ''}</span>
        </div>
        <div class="showcase-mini-card ${card.color}">
            <span>${card.value === 'skip' ? '⊘' : (card.value === 'reverse' ? '⟲' : (card.value === 'draw2' ? '+2' : (card.value === 'wild_draw4' ? '+4' : (card.value === 'wild' ? '★' : card.value))))}</span>
        </div>
    `;

    container.appendChild(banner);

    setTimeout(() => {
        banner.style.transition = 'opacity 0.4s, transform 0.4s';
        banner.style.opacity = '0';
        banner.style.transform = 'translateX(-50%) translateY(-15px)';
        setTimeout(() => banner.remove(), 400);
    }, 2200);
}

// ---- Draw card flight from deck to hand ----
export function flyCardFromDeck({ targetRect, container, duration = 340 }) {
    return new Promise(resolve => {
        if (!container || !targetRect || isReducedMotion()) return resolve();

        const drawEl = container.querySelector('#draw-pile');
        if (!drawEl) return resolve();

        const sourceRect = drawEl.getBoundingClientRect();
        const clone = document.createElement('div');
        clone.className = 'card card-back flying-card-3d';
        clone.innerHTML = '<span>UNO</span>';
        clone.style.position = 'fixed';
        clone.style.left = `${sourceRect.left}px`;
        clone.style.top = `${sourceRect.top}px`;
        clone.style.width = `${sourceRect.width}px`;
        clone.style.height = `${sourceRect.height}px`;
        clone.style.zIndex = '9998';
        clone.style.pointerEvents = 'none';

        document.body.appendChild(clone);

        const deltaX = (targetRect.left + targetRect.width / 2) - (sourceRect.left + sourceRect.width / 2);
        const deltaY = (targetRect.top + targetRect.height / 2) - (sourceRect.top + sourceRect.height / 2);

        const anim = clone.animate([
            { transform: 'translate3d(0, 0, 0) scale(1) rotate(0deg)', opacity: 1 },
            { transform: `translate3d(${deltaX * 0.5}px, ${deltaY * 0.5 - 40}px, 40px) scale(1.1) rotate(15deg)`, opacity: 1, offset: 0.5 },
            { transform: `translate3d(${deltaX}px, ${deltaY}px, 0) scale(0.9) rotate(0deg)`, opacity: 0.8 }
        ], {
            duration,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            fill: 'forwards'
        });

        anim.onfinish = () => {
            clone.remove();
            resolve();
        };
    });
}

// ---- Card play animation for the top card element ----
export function animateCardPlay(element, container) {
    return new Promise(resolve => {
        if (!element) return resolve();

        const themeId = CoinManager.getInstance().getEquippedDeck();
        const theme = getTheme(themeId);

        // Slam effect
        element.style.transition = 'transform 0.15s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.15s';
        element.style.transform = 'scale(1.15) translateY(-8px)';
        element.style.boxShadow = `0 15px 30px rgba(0,0,0,0.5), 0 0 25px ${theme.glowColor || 'rgba(255,255,255,0.4)'}`;

        setTimeout(() => {
            element.style.transform = '';
            element.style.boxShadow = '';
            resolve();
        }, 180);
    });
}

// ---- UNO call animation ----
export function animateUnoCall(container, playerName) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const themeId = CoinManager.getInstance().getEquippedDeck();
        const theme = getTheme(themeId);

        const el = document.createElement('div');
        el.className = 'uno-callout';
        el.innerHTML = `
            <div class="shockwave"></div>
            <h1>UNO!</h1>
            <p>${playerName}</p>
        `;
        container.appendChild(el);

        // Spawn theme particles
        spawnParticles(el, theme.particleColors, 24, themeId === 'rickandmorty' ? 'portal' : 'default');

        setTimeout(() => {
            el.style.transition = 'opacity 0.4s';
            el.style.opacity = '0';
            setTimeout(() => {
                el.remove();
                resolve();
            }, 400);
        }, 1800);
    });
}

// ---- UNO Challenge Penalty Alert ----
export function animateChallengePenalty(container, challengerName, targetName) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const el = document.createElement('div');
        el.className = 'challenge-penalty-banner animate-bounce-in';
        el.innerHTML = `
            <div class="challenge-icon">🚨</div>
            <div class="challenge-title">UNO CONTESTADO!</div>
            <div class="challenge-desc"><strong>${challengerName}</strong> pegou <strong>${targetName}</strong> sem falar UNO!</div>
            <div class="challenge-penalty-badge">+2 Cartas de Penalidade</div>
        `;
        container.appendChild(el);

        spawnParticles(el, ['#FF0000', '#FFA500', '#FFFFFF'], 30);

        setTimeout(() => {
            el.style.transition = 'opacity 0.4s, transform 0.4s';
            el.style.opacity = '0';
            el.style.transform = 'translate(-50%, -50%) scale(0.9)';
            setTimeout(() => {
                el.remove();
                resolve();
            }, 400);
        }, 2600);
    });
}

// ---- Confetti ----
export function showConfetti(container) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const themeId = CoinManager.getInstance().getEquippedDeck();
        const theme = getTheme(themeId);
        const colors = theme.particleColors || ['#ED1C24', '#0956BF', '#379711', '#ECD407'];

        for (let i = 0; i < 70; i++) {
            const confetti = document.createElement('div');
            confetti.className = 'confetti';
            const color = colors[Math.floor(Math.random() * colors.length)];
            const size = 6 + Math.random() * 8;
            const isCircle = Math.random() > 0.5;

            confetti.style.cssText = `
                background-color: ${color};
                left: ${Math.random() * 100}vw;
                width: ${size}px;
                height: ${isCircle ? size : size * 0.4}px;
                border-radius: ${isCircle ? '50%' : '2px'};
                animation-delay: ${Math.random() * 1.5}s;
                animation-duration: ${2.5 + Math.random() * 2}s;
            `;
            container.appendChild(confetti);
        }
        setTimeout(() => {
            container.querySelectorAll('.confetti').forEach(c => c.remove());
            resolve();
        }, 5000);
    });
}

// ---- Skip effect ----
export function animateSkip(container) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'effect-overlay';
        overlay.innerHTML = '<div class="effect-text skip">⊘ BLOQUEADO!</div>';
        container.appendChild(overlay);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.3s';
            overlay.style.opacity = '0';
            setTimeout(() => { overlay.remove(); resolve(); }, 300);
        }, 800);
    });
}

// ---- Reverse effect ----
export function animateReverse(container) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'effect-overlay';
        overlay.innerHTML = '<div class="effect-text reverse" style="animation: reverse-arrows 0.6s ease-in-out">⟲ INVERTEU!</div>';
        container.appendChild(overlay);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.3s';
            overlay.style.opacity = '0';
            setTimeout(() => { overlay.remove(); resolve(); }, 300);
        }, 800);
    });
}

// ---- Draw penalty effect (+2/+4) ----
export function animateDrawPenalty(container, count) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'effect-overlay';
        overlay.innerHTML = `<div class="effect-text draw" style="animation: draw-penalty 0.5s cubic-bezier(0.16, 1, 0.3, 1)">+${count}</div>`;
        container.appendChild(overlay);

        const themeId = CoinManager.getInstance().getEquippedDeck();
        const theme = getTheme(themeId);
        spawnParticles(overlay, ['#FF4400', '#FF8800', '#FFCC00', ...theme.particleColors], 18);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.3s';
            overlay.style.opacity = '0';
            setTimeout(() => { overlay.remove(); resolve(); }, 300);
        }, 1000);
    });
}

// ---- Coin earn animation ----
export function animateCoinEarn(container, amount) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const el = document.createElement('div');
        el.className = 'coins-earned';
        el.textContent = `🪙 +${amount} Moedas!`;
        container.appendChild(el);

        setTimeout(() => {
            el.style.transition = 'opacity 0.5s';
            el.style.opacity = '0';
            setTimeout(() => { el.remove(); resolve(); }, 500);
        }, 2500);
    });
}

// =========================================================
// Fullscreen Special Effects (One Piece & Anime Decks)
// =========================================================

// ---- Law's ROOM & Shambles (Reverse) ----
export function animateLawRoom(container, playerName) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'law-room-overlay';
        overlay.innerHTML = `
            <div class="law-room-dome"></div>
            <div class="law-room-grid"></div>
            <div class="law-slash-line"></div>
            <div class="law-room-hud">
                <div class="law-sub-text">TRAFALGAR LAW</div>
                <div class="law-title-text" id="law-title">ROOM!</div>
                <div class="law-player-text">${playerName} inverteu a rotação espacial!</div>
            </div>
        `;
        container.appendChild(overlay);

        // Spin table direction indicator rapidly
        const dirEl = container.querySelector('#direction-indicator');
        if (dirEl) {
            dirEl.style.transition = 'transform 0.5s cubic-bezier(0.68, -0.55, 0.265, 1.55)';
            dirEl.style.transform = 'scale(1.4) rotate(720deg)';
            setTimeout(() => {
                if (dirEl) dirEl.style.transform = '';
            }, 600);
        }

        // Screenshake
        container.classList.add('screen-rumble');
        setTimeout(() => container.classList.remove('screen-rumble'), 600);

        // Switch title to "SHAMBLES!" and trigger slash line
        setTimeout(() => {
            const titleEl = overlay.querySelector('#law-title');
            if (titleEl) {
                titleEl.textContent = 'SHAMBLES!';
                titleEl.classList.add('shambles-pulse');
            }
            overlay.classList.add('slash-active');
            spawnParticles(overlay, ['#00FFFF', '#80FFFF', '#FFFFFF', '#00B4FF'], 30);
        }, 420);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.4s ease';
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.remove();
                resolve();
            }, 400);
        }, 1500);
    });
}

// ---- Garp's Galaxy Impact (+2) ----
export function animateGalaxyImpact(container, playerName, count) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'galaxy-impact-overlay';
        overlay.innerHTML = `
            <div class="galaxy-shockwave-circle"></div>
            <div class="galaxy-lightning-ring"></div>
            <div class="galaxy-hud">
                <div class="galaxy-sub">MONKEY D. GARP</div>
                <div class="galaxy-title">GALAXY IMPACT!</div>
                <div class="galaxy-penalty">+${count} CARTAS!</div>
                <div class="galaxy-player">${playerName} lançou o Punho de Ferro!</div>
            </div>
        `;
        container.appendChild(overlay);

        container.classList.add('screen-rumble-heavy');
        setTimeout(() => container.classList.remove('screen-rumble-heavy'), 700);

        spawnParticles(overlay, ['#FF0000', '#FFD700', '#FFFFFF', '#8B0000'], 35);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.35s ease';
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.remove();
                resolve();
            }, 350);
        }, 1400);
    });
}

// ---- Usopp's Firebird Star (+4) ----
export function animateFirebirdStar(container, playerName, count) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'firebird-star-overlay';
        overlay.innerHTML = `
            <div class="firebird-flame-vortex"></div>
            <div class="firebird-hud">
                <div class="firebird-sub">GOD USOPP / SOGEKING</div>
                <div class="firebird-title">HISSATSU: FIREBIRD STAR!</div>
                <div class="firebird-penalty">+${count} CARTAS!</div>
                <div class="firebird-player">${playerName} incendiou a partida!</div>
            </div>
        `;
        container.appendChild(overlay);

        container.classList.add('screen-rumble');
        setTimeout(() => container.classList.remove('screen-rumble'), 600);

        spawnParticles(overlay, ['#FF2200', '#FF6600', '#FFD700', '#FFAA00'], 40);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.4s ease';
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.remove();
                resolve();
            }, 400);
        }, 1600);
    });
}

// ---- Jinbe's Gyojin Karate (Skip) ----
export function animateGyojinKarate(container, playerName) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'gyojin-karate-overlay';
        overlay.innerHTML = `
            <div class="gyojin-wave-surge"></div>
            <div class="gyojin-hud">
                <div class="gyojin-sub">JINBE - CAVALEIRO DO MAR</div>
                <div class="gyojin-title">GYOJIN KARATE!</div>
                <div class="gyojin-badge">⊘ TURNO BLOQUEADO!</div>
                <div class="gyojin-player">${playerName} bloqueou o próximo pirata!</div>
            </div>
        `;
        container.appendChild(overlay);

        spawnParticles(overlay, ['#0088FF', '#00FFFF', '#FFFFFF', '#0044AA'], 25);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.35s ease';
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.remove();
                resolve();
            }, 350);
        }, 1300);
    });
}

// ---- Sogeking's Lock On (Wild) ----
export function animateSogekingWild(container, playerName, chosenColor) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const colorNames = { red: 'Vermelho', blue: 'Azul', green: 'Verde', yellow: 'Amarelo' };
        const colorName = colorNames[chosenColor] || 'Nova Cor';

        const overlay = document.createElement('div');
        overlay.className = 'sogeking-wild-overlay';
        overlay.innerHTML = `
            <div class="sogeking-reticle"></div>
            <div class="sogeking-hud">
                <div class="sogeking-sub">SOGEKING - REI DOS ATIRADORES</div>
                <div class="sogeking-title">LOCK ON! ★</div>
                <div class="sogeking-color" style="color: var(--uno-${chosenColor || 'yellow'});">${colorName.toUpperCase()} ESCOLHIDO!</div>
                <div class="sogeking-player">${playerName} definiu o rumo dos mares!</div>
            </div>
        `;
        container.appendChild(overlay);

        spawnParticles(overlay, ['#FFD700', '#FFCC00', '#FFFFFF', '#FFA500'], 25);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.35s ease';
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.remove();
                resolve();
            }, 350);
        }, 1300);
    });
}

// ---- Hand Swap Animation (7 Rule) ----
export function animateHandSwap(container, player1Name, player2Name) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'event-banner-overlay';
        overlay.innerHTML = `
            <div class="event-banner animate-bounce-in">
                <div class="event-banner-icon">🔄</div>
                <div class="event-banner-title">TROCA DE MÃOS!</div>
                <div class="event-banner-desc">
                    <strong>${player1Name}</strong> trocou de mão com <strong>${player2Name}</strong>!
                </div>
                <div class="event-banner-rule">Regra do 7</div>
            </div>
        `;
        container.appendChild(overlay);

        spawnParticles(overlay, ['#3B82F6', '#60A5FA', '#FFFFFF', '#93C5FD'], 20);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.5s ease';
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.remove();
                resolve();
            }, 500);
        }, 2200);
    });
}

// ---- Hands Rotated Animation (0 Rule) ----
export function animateHandsRotated(container) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'event-banner-overlay';
        overlay.innerHTML = `
            <div class="event-banner animate-bounce-in">
                <div class="event-banner-icon">🌀</div>
                <div class="event-banner-title">RODADA DE MÃOS!</div>
                <div class="event-banner-desc">
                    Todas as mãos da mesa foram rotacionadas!
                </div>
                <div class="event-banner-rule">Regra do 0</div>
            </div>
        `;
        container.appendChild(overlay);

        spawnParticles(overlay, ['#8B5CF6', '#A78BFA', '#FFFFFF', '#C4B5FD'], 20);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.5s ease';
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.remove();
                resolve();
            }, 500);
        }, 2200);
    });
}

// ---- Draw 4 Challenge Prompt ----
export function animateDraw4Challenge(container, challengerName, wasBluff) {
    return new Promise(resolve => {
        if (!container) return resolve();

        const overlay = document.createElement('div');
        overlay.className = 'event-banner-overlay';
        if (wasBluff) {
            overlay.innerHTML = `
                <div class="event-banner animate-bounce-in" style="border-color: #EF4444;">
                    <div class="event-banner-icon">🎭</div>
                    <div class="event-banner-title" style="color: #EF4444;">BLEFE DESCOBERTO!</div>
                    <div class="event-banner-desc">
                        <strong>${challengerName}</strong> desafiou o +4 e estava certo!<br>
                        O jogador que blefou compra 4 cartas!
                    </div>
                </div>
            `;
            spawnParticles(overlay, ['#EF4444', '#F97316', '#FFFFFF', '#FCA5A5'], 25);
        } else {
            overlay.innerHTML = `
                <div class="event-banner animate-bounce-in" style="border-color: #10B981;">
                    <div class="event-banner-icon">✅</div>
                    <div class="event-banner-title" style="color: #10B981;">+4 LEGÍTIMO!</div>
                    <div class="event-banner-desc">
                        <strong>${challengerName}</strong> desafiou mas o +4 era válido!<br>
                        O desafiante compra 6 cartas de penalidade!
                    </div>
                </div>
            `;
            spawnParticles(overlay, ['#10B981', '#34D399', '#FFFFFF', '#6EE7B7'], 25);
        }
        container.appendChild(overlay);

        setTimeout(() => {
            overlay.style.transition = 'opacity 0.5s ease';
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.remove();
                resolve();
            }, 500);
        }, 2800);
    });
}

