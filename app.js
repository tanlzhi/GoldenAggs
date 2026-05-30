/**
 * 砸金蛋游戏主逻辑
 * 规则：
 *   1. 9 个金蛋对应 9 张纸条（每蛋一条）
 *   2. 每局可开启 2 个金蛋
 *   3. 砸满 2 个后，需点"下一局"重新打乱顺序，方可继续砸
 */

// 9 张纸条内容（按编号 1~9，对应用户给定的奖项）
const PAPERS = [
    '今天不用写作业',          // 1
    '今天要写作业',            // 2
    '作业双倍',                // 3
    '作业减半',                // 4
    '无',                      // 5
    '钻肉',                    // 6
    '大声说：湖北肉妈，48码大肉脚', // 7
    '再来一次',                // 8
    '红烧牛肉'                 // 9
];

const TOTAL_EGGS = 9;
const EGGS_PER_ROUND = 2;      // 每局可砸开的金蛋数

// ========== 状态 ==========
const state = {
    round: 1,                  // 当前局数
    openedThisRound: 0,        // 本局已开启数量
    history: [],               // 历史记录 [{round, paperIdx, paperText, time}]
    eggOrder: [],              // 当前局蛋格 → 纸条索引的映射（打乱用）
    pendingShow: null,
};

// ========== DOM 元素 ==========
const eggGrid = document.getElementById('eggGrid');
const remainCountEl = document.getElementById('remainCount');
const openedCountEl = document.getElementById('openedCount');
const listContainer = document.getElementById('listContainer');
const modalMask = document.getElementById('modalMask');
const modalContent = document.getElementById('modalContent');
const modalCloseBtn = document.getElementById('modalCloseBtn');
const nextRoundBtn = document.getElementById('nextRoundBtn');
const resetBtn = document.getElementById('resetBtn');
const hammer = document.getElementById('hammer');
const roundTipEl = document.getElementById('roundTip');

// ========== 用户信息 ==========
async function loadUserInfo() {
    const avatarEl = document.getElementById('userAvatar');
    const nameEl = document.getElementById('userName');
    const deptEl = document.getElementById('userDept');

    avatarEl.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44"><rect width="44" height="44" fill="%23ffd700"/><text x="22" y="28" text-anchor="middle" font-size="20" fill="%238b0000" font-weight="bold">福</text></svg>'
    );

    try {
        const res = await fetch('/ts:auth/tauth/info.ashx', { credentials: 'include' });
        if (!res.ok) throw new Error('not ok');
        const data = await res.json();
        if (data && data.EngName) {
            avatarEl.src = `https://r.hrc.woa.com/photo/150/${data.EngName}.png?default_when_absent=true`;
            avatarEl.onerror = () => {
                avatarEl.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(
                    '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44"><rect width="44" height="44" fill="%23ffd700"/><text x="22" y="28" text-anchor="middle" font-size="20" fill="%238b0000" font-weight="bold">福</text></svg>'
                );
            };
        }
        if (data && data.ChnName) nameEl.textContent = data.ChnName;
        if (data && data.DeptNameString) {
            deptEl.textContent = data.DeptNameString.split('/').pop() || '欢迎参与活动';
        }
    } catch (e) {
        nameEl.textContent = '幸运玩家';
        deptEl.textContent = '欢迎参与活动';
    }
}

// ========== Fisher-Yates 洗牌 ==========
function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ========== 渲染金蛋（每局调用，重新打乱） ==========
function renderEggs() {
    // 重新打乱：第 i 个蛋格 → state.eggOrder[i] 张纸条
    state.eggOrder = shuffle([...Array(TOTAL_EGGS).keys()]);

    eggGrid.innerHTML = '';
    for (let i = 0; i < TOTAL_EGGS; i++) {
        const paperIdx = state.eggOrder[i];
        const paperText = PAPERS[paperIdx];
        const cell = document.createElement('div');
        cell.className = 'egg-cell';
        cell.innerHTML = `
            <div class="egg-base"></div>
            <div class="egg" data-cell="${i}" data-paper="${paperIdx}">
                <div class="egg-burst"></div>
                <div class="egg-shell"></div>
                <div class="egg-half egg-top"></div>
                <div class="egg-half egg-bottom"></div>
                <div class="egg-number">${i + 1}</div>
                <div class="egg-paper">${paperText}</div>
            </div>
        `;
        eggGrid.appendChild(cell);
    }

    eggGrid.querySelectorAll('.egg').forEach(egg => {
        egg.addEventListener('click', onEggClick);
    });
}

// ========== 砸金蛋 ==========
function onEggClick(e) {
    const egg = e.currentTarget;
    if (egg.classList.contains('cracked') || state.openedThisRound >= EGGS_PER_ROUND) {
        flashRoundTip();
        return;
    }

    triggerHammerSmash(e.clientX, e.clientY);

    egg.classList.add('smashing');
    playSound('hit');

    setTimeout(() => {
        egg.classList.remove('smashing');
        crackEgg(egg);
    }, 280);
}

function crackEgg(egg) {
    if (egg.classList.contains('cracked')) return;
    if (state.openedThisRound >= EGGS_PER_ROUND) return;

    const paperIdx = Number(egg.dataset.paper);
    egg.classList.add('cracked');
    playSound('crack');

    state.openedThisRound += 1;
    const isRoundFull = state.openedThisRound >= EGGS_PER_ROUND;

    // 仅在本局已用满次数时，才锁定其它未开的蛋（视觉提示）
    if (isRoundFull) {
        eggGrid.querySelectorAll('.egg').forEach(el => {
            if (!el.classList.contains('cracked')) el.classList.add('locked');
        });
    }

    // 加入历史
    const record = {
        round: state.round,
        paperIdx,
        paperText: PAPERS[paperIdx],
        time: new Date()
    };
    state.history.push(record);
    addHistoryCard(record);
    updateStats();

    // 显示弹窗
    state.pendingShow = paperIdx;
    setTimeout(() => {
        if (state.pendingShow === paperIdx) {
            showPaperModal(PAPERS[paperIdx]);
            state.pendingShow = null;
        }
    }, 900);

    // 用满本局次数后，显示"下一局"按钮；否则只更新提示
    setTimeout(() => {
        if (isRoundFull) {
            nextRoundBtn.classList.add('show');
            updateRoundTip('done');
        } else {
            updateRoundTip('mid');
        }
    }, 1100);
}

// ========== 锤子动画 ==========
function triggerHammerSmash(x, y) {
    if (!hammer || window.matchMedia('(max-width: 768px)').matches) return;
    // 让锤头中心对准点击点：锤子盒 130x130，锤头中心约在 (75, 30)
    hammer.style.transform = `translate(${x - 75}px, ${y - 30}px)`;
    hammer.classList.remove('smashing');
    void hammer.offsetWidth;
    hammer.classList.add('smashing');
    setTimeout(() => hammer.classList.remove('smashing'), 500);
}

document.addEventListener('mousemove', (e) => {
    if (!hammer || window.matchMedia('(max-width: 768px)').matches) return;
    const target = e.target;
    if (target && (target.closest('.egg') || target.closest('.egg-grid'))) {
        const roundFull = state.openedThisRound >= EGGS_PER_ROUND;
        hammer.style.opacity = roundFull ? '0.35' : '1';
        if (!hammer.classList.contains('smashing')) {
            hammer.style.transform = `translate(${e.clientX - 75}px, ${e.clientY - 30}px)`;
        }
    } else {
        hammer.style.opacity = '0';
    }
});

// ========== 顶部统计/提示 ==========
function updateStats() {
    remainCountEl.textContent = state.round;
    openedCountEl.textContent = state.history.length;
}

function updateRoundTip(stage) {
    // stage: 'init' | 'mid' | 'done'
    if (stage === 'done') {
        roundTipEl.innerHTML = `
            <span class="tip-dot tip-dot-done"></span>
            <span>本局已开启 <b>${EGGS_PER_ROUND}/${EGGS_PER_ROUND}</b> 个 · 点击右下「下一局」重新打乱</span>
        `;
        roundTipEl.classList.add('done');
    } else if (stage === 'mid') {
        roundTipEl.innerHTML = `
            <span class="tip-dot"></span>
            <span>第 <b>${state.round}</b> 局 · 已开 <b>${state.openedThisRound}/${EGGS_PER_ROUND}</b> · 再砸 <b>${EGGS_PER_ROUND - state.openedThisRound}</b> 个进入下一局</span>
        `;
        roundTipEl.classList.remove('done');
    } else {
        roundTipEl.innerHTML = `
            <span class="tip-dot"></span>
            <span>第 <b>${state.round}</b> 局 · 请选择金蛋砸开（每局可砸 <b>${EGGS_PER_ROUND}</b> 个）</span>
        `;
        roundTipEl.classList.remove('done');
    }
}

function flashRoundTip() {
    roundTipEl.classList.remove('flash');
    void roundTipEl.offsetWidth;
    roundTipEl.classList.add('flash');
}

// ========== 历史记录 ==========
function addHistoryCard(record) {
    const empty = listContainer.querySelector('.list-empty');
    if (empty) empty.remove();

    const card = document.createElement('div');
    card.className = 'list-card';
    const t = record.time;
    const timeStr = `${String(t.getHours()).padStart(2,'0')}:${String(t.getMinutes()).padStart(2,'0')}:${String(t.getSeconds()).padStart(2,'0')}`;
    card.innerHTML = `
        <div class="list-card-num">${record.round}</div>
        <div class="list-card-body">
            <div class="list-card-content">${record.paperText}</div>
            <div class="list-card-meta">第 ${record.round} 局 · ${timeStr} · 编号 ${record.paperIdx + 1}</div>
        </div>
    `;
    listContainer.prepend(card);
}

function clearHistory() {
    listContainer.innerHTML = '<div class="list-empty">还未开启任何金蛋，快去砸一个吧 🔨</div>';
}

// ========== 弹窗 ==========
function showPaperModal(text) {
    modalContent.textContent = text;
    modalMask.classList.add('show');
}

modalCloseBtn.addEventListener('click', () => {
    modalMask.classList.remove('show');
});

modalMask.addEventListener('click', (e) => {
    if (e.target === modalMask) modalMask.classList.remove('show');
});

// ========== 下一局：重新打乱 ==========
nextRoundBtn.addEventListener('click', () => {
    state.round += 1;
    state.openedThisRound = 0;
    nextRoundBtn.classList.remove('show');

    // 加退场动画
    eggGrid.classList.add('shuffling');
    setTimeout(() => {
        renderEggs();
        eggGrid.classList.remove('shuffling');
        eggGrid.classList.add('shuffled-in');
        setTimeout(() => eggGrid.classList.remove('shuffled-in'), 600);
        updateStats();
        updateRoundTip('init');
        modalMask.classList.remove('show');
    }, 450);
});

// ========== 重置全部 ==========
resetBtn.addEventListener('click', () => {
    if (state.history.length > 0 && !confirm('确定要清空全部历史并从第 1 局开始吗？')) return;
    state.round = 1;
    state.openedThisRound = 0;
    state.history = [];
    nextRoundBtn.classList.remove('show');
    renderEggs();
    updateStats();
    updateRoundTip('init');
    clearHistory();
    modalMask.classList.remove('show');
});

// ========== 简易音效 ==========
let audioCtx = null;
function getAudioCtx() {
    if (!audioCtx) {
        try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    }
    return audioCtx;
}

function playSound(type) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'hit') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(60, now + 0.08);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.13);
    } else if (type === 'crack') {
        [440, 660, 880].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now + i * 0.04);
            gain.gain.setValueAtTime(0.15, now + i * 0.04);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.4);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now + i * 0.04);
            osc.stop(now + i * 0.04 + 0.4);
        });
    }
}

// ========== 启动 ==========
function init() {
    loadUserInfo();
    renderEggs();
    updateStats();
    updateRoundTip('init');
}

document.addEventListener('DOMContentLoaded', init);
