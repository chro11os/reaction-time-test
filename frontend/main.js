const { invoke } = window.__TAURI__.core;

const menuScreen = document.getElementById('menu-screen');
const statsScreen = document.getElementById('stats-screen');
const gameArea = document.getElementById('game-area');

const mainStartBtn = document.getElementById('main-start-btn');
const statsBtn = document.getElementById('stats-btn');
const statsBackBtn = document.getElementById('stats-back-btn');
const backToMenuBtn = document.getElementById('back-to-menu-btn');
const restartBtn = document.getElementById('restart-btn');

const message = document.getElementById('message');
const subMessage = document.getElementById('sub-message');
const resultsDiv = document.getElementById('results');
const resultRankDisplay = document.getElementById('result-rank-display');
const currentRankSpan = document.getElementById('current-rank');
const currentRankIcon = document.getElementById('current-rank-icon');
const rpChangeDisplay = document.getElementById('rp-change-display');
const sessionChartContainer = document.getElementById('session-chart-container');

const lifetimeAvgSpan = document.getElementById('lifetime-avg');
const totalTestsSpan = document.getElementById('total-tests');
const overallRankSpan = document.getElementById('overall-rank');
const overallRankIcon = document.getElementById('overall-rank-icon');

const hzSpan = document.getElementById('hz');
const fpsSpan = document.getElementById('fps');
const jitterSpan = document.getElementById('jitter');
const bestSpan = document.getElementById('best');
const sessionMinSpan = document.getElementById('session-min');
const sessionMaxSpan = document.getElementById('session-max');
const roundCountSpan = document.getElementById('round-count');

let state = 'menu';
let startTime = 0;
let rounds = [];
let waitTimeout = null;
let performanceChart = null;
let sessionChart = null;

let allTimeBest = Infinity;
let sessionMin = Infinity;
let sessionMax = 0;

let frameTimes = [];
let lastFrameTime = performance.now();

let estimatedHz = 0;

function getRankInfo(rp) {
    if (rp === 0) {
        return { name: "Unranked", icon: "rank_icons/shield-unranked.png" };
    }

    const tiers = ["Wood", "Bronze", "Silver", "Gold", "Platinum", "Amethyst", "Ruby", "Master"];
    
    // Each tier has 12 levels, each level is 100 RP.
    // Wood 1: 0-99 RP (but we handle 0 as Unranked above)
    // Master 12: 9500+ RP
    
    let tierIndex = Math.floor(rp / 1200);
    if (tierIndex >= tiers.length) tierIndex = tiers.length - 1;
    
    const tierName = tiers[tierIndex];
    const rpInTier = rp % 1200;
    let level = Math.floor(rpInTier / 100) + 1;
    if (rp >= 9600) level = 12; // Cap at 12

    return {
        name: `${tierName} ${level}`,
        icon: `rank_icons/${tierName}/shield-${tierName.toLowerCase()}-${level}.png`
    };
}

function updateMetrics() {
    // Optimization: Pause metrics loop during test phases to minimize CPU jitter
    if (state === 'waiting' || state === 'react') {
        requestAnimationFrame(updateMetrics);
        return;
    }

    const now = performance.now();
    const delta = now - lastFrameTime;
    lastFrameTime = now;

    frameTimes.push(delta);
    if (frameTimes.length > 120) frameTimes.shift();

    const avgDelta = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    const fps = Math.round(1000 / avgDelta);
    
    const jitter = Math.sqrt(
        frameTimes.map(t => Math.pow(t - avgDelta, 2)).reduce((a, b) => a + b, 0) / frameTimes.length
    );

    fpsSpan.textContent = fps;
    jitterSpan.textContent = jitter.toFixed(2);

    requestAnimationFrame(updateMetrics);
}

function calibrateHz() {
    let frames = 0;
    let start = performance.now();
    let duration = 2000;
    
    function measure(now) {
        frames++;
        if (now - start >= duration) {
            estimatedHz = Math.round((frames * 1000) / (now - start));
            hzSpan.textContent = estimatedHz;
            return;
        }
        requestAnimationFrame(measure);
    }
    requestAnimationFrame(measure);
}

async function init() {
    try {
        const best = await invoke('get_best_score');
        if (best !== null) {
            allTimeBest = best;
            bestSpan.textContent = allTimeBest.toFixed(2);
        }
    } catch (e) {
        console.error('Failed to load best score', e);
    }
    
    requestAnimationFrame(updateMetrics);
    calibrateHz();
}

function showMenu() {
    state = 'menu';
    clearTimeout(waitTimeout);
    menuScreen.classList.remove('hidden');
    gameArea.classList.add('hidden');
    statsScreen.classList.add('hidden');
    resultRankDisplay.classList.add('hidden');
    sessionChartContainer.classList.add('hidden');
}

async function showStats() {
    state = 'stats';
    menuScreen.classList.add('hidden');
    statsScreen.classList.remove('hidden');
    
    const rpHistory = await invoke('get_rp_history');
    const globalStats = await invoke('get_global_stats');
    
    lifetimeAvgSpan.textContent = globalStats.current_rp || "0";
    totalTestsSpan.textContent = globalStats.count || "0";
    
    const rankInfo = getRankInfo(globalStats.current_rp);
    overallRankSpan.textContent = rankInfo.name;
    if (rankInfo.icon) {
        overallRankIcon.src = rankInfo.icon;
        overallRankIcon.classList.remove('hidden');
    } else {
        overallRankIcon.classList.add('hidden');
    }
    
    renderChart(rpHistory);
}

function renderChart(history) {
    const ctx = document.getElementById('performanceChart').getContext('2d');
    if (performanceChart) performanceChart.destroy();

    performanceChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: history.map((_, i) => i + 1),
            datasets: [{
                label: 'Rank Points (RP)',
                data: history,
                borderColor: '#1e90ff',
                backgroundColor: 'rgba(30, 144, 255, 0.1)',
                borderWidth: 2,
                tension: 0.3,
                fill: true,
                pointRadius: 3,
                pointBackgroundColor: '#1e90ff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: { grid: { color: 'rgba(255, 255, 255, 0.1)' }, ticks: { color: '#ffffff' } },
                x: { grid: { display: false }, ticks: { color: '#ffffff' } }
            }
        }
    });
}

function showGameArea() {
    state = 'idle';
    menuScreen.classList.add('hidden');
    gameArea.classList.remove('hidden');
    gameArea.className = 'idle';
    message.textContent = 'Click to Start';
    subMessage.textContent = '5 rounds to average';
    resultRankDisplay.classList.add('hidden');
    sessionChartContainer.classList.add('hidden');
}

function startGame() {
    rounds = [];
    roundCountSpan.textContent = "0";
    restartBtn.classList.add('hidden');
    resultsDiv.classList.add('hidden');
    resultRankDisplay.classList.add('hidden');
    sessionChartContainer.classList.add('hidden');
    nextRound();
}

function nextRound() {
    state = 'waiting';
    gameArea.className = 'waiting';
    message.textContent = 'Wait for Green...';
    subMessage.textContent = `Round ${rounds.length + 1} of 5`;
    roundCountSpan.textContent = rounds.length;
    resultsDiv.classList.add('hidden');
    sessionChartContainer.classList.add('hidden');

    const waitTime = 3000 + Math.random() * 2000;
    waitTimeout = setTimeout(() => {
        // Optimization: Use requestAnimationFrame to ensure the color change
        // is scheduled at the start of the next refresh cycle.
        requestAnimationFrame((frameTime) => {
            if (state !== 'waiting') return; // Safety check for early-click
            state = 'react';
            gameArea.className = 'react';
            message.textContent = 'CLICK!';
            startTime = frameTime; // Use the frame's presentation time for maximum accuracy
        });
    }, waitTime);
}

function handleInteraction(e) {
    if (e.target === restartBtn || e.target === backToMenuBtn) return;
    if (state === 'menu' || state === 'stats') return;

    if (state === 'idle') {
        startGame();
    } else if (state === 'waiting') {
        clearTimeout(waitTimeout);
        state = 'idle';
        gameArea.className = 'idle';
        message.textContent = 'Too Early!';
        subMessage.textContent = 'Click to try again.';
    } else if (state === 'react') {
        // Optimization: Use the hardware-captured event.timeStamp for measurement
        // This is captured closer to the interrupt than performance.now() is.
        const endTime = e.timeStamp;
        const reactionTime = endTime - startTime;
        
        if (reactionTime < sessionMin) sessionMin = reactionTime;
        if (reactionTime > sessionMax) sessionMax = reactionTime;
        
        sessionMinSpan.textContent = sessionMin.toFixed(2);
        sessionMaxSpan.textContent = sessionMax.toFixed(2);
        
        rounds.push(reactionTime);
        roundCountSpan.textContent = rounds.length;
        
        if (rounds.length < 5) {
            state = 'result';
            gameArea.className = 'result';
            message.textContent = `${reactionTime.toFixed(2)} ms`;
            subMessage.textContent = 'Click for next round';
        } else {
            finishGame();
        }
    } else if (state === 'result') {
        nextRound();
    }
}

async function finishGame() {
    state = 'final_result';
    gameArea.className = 'result';
    const avg = rounds.reduce((a, b) => a + b, 0) / 5;
    message.textContent = `Average: ${avg.toFixed(2)} ms`;
    subMessage.textContent = '5 Round Performance Summary';
    
    let result;
    try {
        result = await invoke('save_record', { score: avg });
    } catch (e) {
        console.error('Failed to save score', e);
        return;
    }

    const rankInfo = getRankInfo(result.new_rp);
    currentRankSpan.textContent = rankInfo.name;
    if (rankInfo.icon) {
        currentRankIcon.src = rankInfo.icon;
        currentRankIcon.classList.remove('hidden');
    } else {
        currentRankIcon.classList.add('hidden');
    }

    rpChangeDisplay.textContent = `${result.rp_change >= 0 ? '+' : ''}${result.rp_change} RP`;
    rpChangeDisplay.className = `rp-change ${result.rp_change >= 0 ? 'rp-positive' : 'rp-negative'}`;

    resultRankDisplay.classList.remove('hidden');
    
    resultsDiv.classList.remove('hidden');
    resultsDiv.innerHTML = rounds.map((r, i) => `Round ${i+1}: <strong>${r.toFixed(2)} ms</strong>`).join('<br>');
    
    renderSessionChart(rounds);
    sessionChartContainer.classList.remove('hidden');

    restartBtn.classList.remove('hidden');

    if (avg < allTimeBest) {
        allTimeBest = avg;
        bestSpan.textContent = avg.toFixed(2);
    }
}

function renderSessionChart(sessionRounds) {
    const ctx = document.getElementById('sessionChart').getContext('2d');
    if (sessionChart) sessionChart.destroy();

    sessionChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['R1', 'R2', 'R3', 'R4', 'R5'],
            datasets: [{
                label: 'Reaction Time (ms)',
                data: sessionRounds,
                backgroundColor: 'rgba(30, 144, 255, 0.6)',
                borderColor: '#1e90ff',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { 
                legend: { display: false },
                tooltip: { enabled: true }
            },
            scales: {
                y: { 
                    beginAtZero: false,
                    grid: { color: 'rgba(255, 255, 255, 0.1)' }, 
                    ticks: { color: '#ffffff' } 
                },
                x: { 
                    grid: { display: false }, 
                    ticks: { color: '#ffffff' } 
                }
            }
        }
    });
}

mainStartBtn.addEventListener('click', showGameArea);
statsBtn.addEventListener('click', showStats);
statsBackBtn.addEventListener('click', showMenu);
backToMenuBtn.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    showMenu();
});

gameArea.addEventListener('mousedown', handleInteraction);
restartBtn.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    startGame();
});

init();
