/**
 * Pyramid — экономический симулятор (DMC, рефералы, NFT)
 * Telegram Mini App
 */

(function () {
  const tg = window.Telegram?.WebApp;
  const STORAGE_KEY = 'pyramid_game_state';

  // ——— Конфиг ———
  const CONFIG = {
    onboardingTargetDmc: 500,
    cycleDurationMs: 60 * 60 * 1000, // 1 час
    cycleBonusMultiplier: 1.5,
    nftMintCost: 5000,
    nftUplineShare: 0.5,
    nftPlatformShare: 0.5,
    nftPrizePoolShare: 0.25,
    referralIncomeShare: 0.1,
    demoBuildings: [
      { id: 'demo_house_1', name: 'Дом', type: 'house', dmcPerClick: 15, emoji: '🏠' },
      { id: 'demo_house_2', name: 'Дом', type: 'house', dmcPerClick: 15, emoji: '🏠' },
      { id: 'demo_biz_1', name: 'Магазин', type: 'business', dmcPerClick: 25, emoji: '🏪' },
      { id: 'demo_biz_2', name: 'Ферма', type: 'business', dmcPerClick: 20, emoji: '🌾' },
      { id: 'demo_house_3', name: 'Коттедж', type: 'house', dmcPerClick: 30, emoji: '🏡' },
    ],
    buildingTypes: [
      { id: 'house_basic', name: 'Дом', cost: 300, dmcPerClick: 10, dmcPerCycle: 5, emoji: '🏠' },
      { id: 'house_cottage', name: 'Коттедж', cost: 1200, dmcPerClick: 25, dmcPerCycle: 15, emoji: '🏡' },
      { id: 'business_shop', name: 'Магазин', cost: 2500, dmcPerClick: 40, dmcPerCycle: 25, emoji: '🏪' },
      { id: 'business_farm', name: 'Ферма', cost: 5000, dmcPerClick: 60, dmcPerCycle: 40, emoji: '🌾' },
    ],
    upgradeCostMultiplier: 2,
    nftLicenseNames: ['Энергетический магнит', 'Водяной босс', 'Банкир'],
  };

  // ——— Состояние ———
  let state = {
    phase: 'onboarding', // onboarding | village
    dmc: 0,
    cycleStartTime: Date.now(),
    cycleCollected: false,
    buildings: [],
    nfts: [],
    referrals: [],
    uplineId: null,
    achievements: [],
    prizePool: 0,
    marketplaceListings: [],
    totalEarned: 0,
    totalClicks: 0,
    referralCode: 'ref_' + Math.random().toString(36).slice(2, 10),
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = { ...state, ...parsed };
        if (parsed.cycleStartTime) state.cycleStartTime = parsed.cycleStartTime;
      }
    } catch (_) {}
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  // ——— DMC и циклы ———
  function addDmc(amount, source) {
    state.dmc = (state.dmc || 0) + amount;
    if (source === 'click') state.totalClicks = (state.totalClicks || 0) + 1;
    if (source === 'click' || source === 'cycle') state.totalEarned = (state.totalEarned || 0) + amount;
    saveState();
  }

  function getCycleAccumulated() {
    const elapsed = Date.now() - (state.cycleStartTime || Date.now());
    const cap = CONFIG.cycleDurationMs;
    const progress = Math.min(1, elapsed / cap);
    let total = 0;
    (state.buildings || []).forEach(b => {
      const template = CONFIG.buildingTypes.find(t => t.id === b.typeId) || {};
      total += (template.dmcPerCycle || 0) * progress * (b.level || 1);
    });
    return Math.floor(total);
  }

  function getCycleTimeLeft() {
    const elapsed = Date.now() - (state.cycleStartTime || Date.now());
    const left = Math.max(0, CONFIG.cycleDurationMs - elapsed);
    const m = Math.floor(left / 60000);
    const s = Math.floor((left % 60000) / 1000);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function isCycleComplete() {
    return Date.now() - (state.cycleStartTime || Date.now()) >= CONFIG.cycleDurationMs;
  }

  function collectCycle() {
    const amount = getCycleAccumulated();
    const fullCycle = isCycleComplete();
    const bonus = fullCycle ? CONFIG.cycleBonusMultiplier : 1;
    const total = Math.floor(amount * bonus);
    if (total > 0) {
      addDmc(total, 'cycle');
      state.cycleStartTime = Date.now();
      state.cycleCollected = false;
      saveState();
      if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
    }
    return total;
  }

  // ——— Онбординг ———
  function finishOnboarding() {
    state.phase = 'village';
    state.dmc = state.dmc; // сохраняем накопленное
    saveState();
    showScreen('village');
    renderVillage();
    startCycleTimer();
  }

  function renderOnboarding() {
    const container = document.getElementById('demo-village');
    const dmcEl = document.getElementById('onboarding-dmc');
    const targetEl = document.getElementById('onboarding-target');
    if (!container) return;
    targetEl.textContent = CONFIG.onboardingTargetDmc;
    container.innerHTML = '';
    CONFIG.demoBuildings.forEach(b => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'building-btn demo-building';
      el.innerHTML = `<span class="building-emoji">${b.emoji}</span><span class="building-name">${b.name}</span><span class="building-dmc">+${b.dmcPerClick}</span>`;
      el.addEventListener('click', () => {
        addDmc(b.dmcPerClick, 'click');
        dmcEl.textContent = state.dmc;
        if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred('light');
        if (state.dmc >= CONFIG.onboardingTargetDmc) finishOnboarding();
      });
      container.appendChild(el);
    });
    dmcEl.textContent = state.dmc;
  }

  // ——— Посёлок ———
  function renderVillage() {
    const container = document.getElementById('player-village');
    const dmcEl = document.getElementById('village-dmc');
    if (!container) return;
    dmcEl.textContent = state.dmc + ' DMC';
    container.innerHTML = '';
    (state.buildings || []).forEach((b, i) => {
      const t = CONFIG.buildingTypes.find(x => x.id === b.typeId);
      if (!t) return;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'building-btn player-building';
      el.innerHTML = `<span class="building-emoji">${t.emoji}</span><span class="building-name">${t.name} Lv.${b.level || 1}</span><span class="building-dmc">+${t.dmcPerClick * (b.level || 1)}</span>`;
      el.addEventListener('click', () => {
        const gain = t.dmcPerClick * (b.level || 1);
        addDmc(gain, 'click');
        renderVillage();
        updateAllDmcBadges();
        if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred('light');
        checkAchievements();
      });
      container.appendChild(el);
    });
    updateCycleTimer();
  }

  function updateAllDmcBadges() {
    const v = state.dmc + ' DMC';
    ['village-dmc', 'shop-dmc', 'nft-dmc', 'market-dmc'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    });
  }

  let cycleTimerInterval;
  function startCycleTimer() {
    if (cycleTimerInterval) clearInterval(cycleTimerInterval);
    function tick() {
      updateCycleTimer();
    }
    tick();
    cycleTimerInterval = setInterval(tick, 1000);
  }

  function updateCycleTimer() {
    const el = document.getElementById('cycle-timer');
    if (!el) return;
    const left = getCycleTimeLeft();
    const complete = isCycleComplete();
    el.textContent = complete ? 'Готово к сбору!' : 'Цикл: ' + left;
    el.classList.toggle('ready', complete);
  }

  // ——— Навигация ———
  function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const screen = document.getElementById('screen-' + screenId);
    if (screen) screen.classList.add('active');
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-screen') === screenId);
    });
    if (screenId === 'shop') renderShop();
    if (screenId === 'nft') renderNft();
    if (screenId === 'referrals') renderReferrals();
    if (screenId === 'leaderboard') renderLeaderboard();
    if (screenId === 'marketplace') renderMarketplace();
    updateAllDmcBadges();
  }

  document.getElementById('app').addEventListener('click', (e) => {
    const nav = e.target.closest('.nav-btn[data-screen]');
    if (nav) showScreen(nav.getAttribute('data-screen'));
  });

  // ——— Магазин ———
  function buyBuilding(typeId) {
    const t = CONFIG.buildingTypes.find(x => x.id === typeId);
    if (!t || state.dmc < t.cost) return;
    state.dmc -= t.cost;
    state.buildings = state.buildings || [];
    state.buildings.push({ typeId, level: 1, id: 'b_' + Date.now() });
    saveState();
    renderShop();
    renderVillage();
    updateAllDmcBadges();
    if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred('medium');
  }

  function upgradeBuilding(building) {
    const t = CONFIG.buildingTypes.find(x => x.id === building.typeId);
    if (!t) return;
    const cost = t.cost * Math.pow(CONFIG.upgradeCostMultiplier, (building.level || 1) - 1);
    if (state.dmc < cost) return;
    state.dmc -= cost;
    building.level = (building.level || 1) + 1;
    saveState();
    renderShop();
    renderVillage();
    updateAllDmcBadges();
  }

  function renderShop() {
    const dmcEl = document.getElementById('shop-dmc');
    if (dmcEl) dmcEl.textContent = state.dmc + ' DMC';
    const list = document.getElementById('shop-buildings-list');
    const upList = document.getElementById('shop-upgrades-list');
    if (list) {
      list.innerHTML = '';
      CONFIG.buildingTypes.forEach(t => {
        const can = state.dmc >= t.cost;
        const el = document.createElement('div');
        el.className = 'shop-item card';
        el.innerHTML = `<span class="shop-emoji">${t.emoji}</span><div><strong>${t.name}</strong><br>+${t.dmcPerClick} за клик, +${t.dmcPerCycle}/цикл</div><div class="shop-price">${t.cost} DMC</div><button type="button" class="btn btn-primary shop-buy" ${!can ? 'disabled' : ''}>Купить</button>`;
        el.querySelector('.shop-buy').addEventListener('click', () => buyBuilding(t.id));
        list.appendChild(el);
      });
    }
    if (upList) {
      upList.innerHTML = '';
      (state.buildings || []).forEach((b, i) => {
        const t = CONFIG.buildingTypes.find(x => x.id === b.typeId);
        if (!t) return;
        const cost = t.cost * Math.pow(CONFIG.upgradeCostMultiplier, (b.level || 1) - 1);
        const can = state.dmc >= cost;
        const div = document.createElement('div');
        div.className = 'shop-item card';
        div.innerHTML = `${t.emoji} ${t.name} Lv.${b.level || 1} → Lv.${(b.level || 1) + 1} | ${cost} DMC <button type="button" class="btn btn-primary shop-upgrade" ${!can ? 'disabled' : ''}>Улучшить</button>`;
        div.querySelector('.shop-upgrade').addEventListener('click', () => upgradeBuilding(b));
        upList.appendChild(div);
      });
    }
    if (upList && (state.buildings || []).length === 0) {
      const empty = document.createElement('p');
      empty.className = 'hint';
      empty.textContent = 'Купите дом в разделе «Дома».';
      upList.appendChild(empty);
    }
  }
  (function initShopSkins() {
    const skinsList = document.getElementById('shop-skins-list');
    if (skinsList) skinsList.innerHTML = '<p class="hint">Скины для построек появятся в обновлениях.</p>';
  })();

  // ——— NFT ———
  function mintNft() {
    if (state.dmc < CONFIG.nftMintCost) return;
    state.dmc -= CONFIG.nftMintCost;
    const toUplines = Math.floor(CONFIG.nftMintCost * CONFIG.nftUplineShare);
    const toPlatform = CONFIG.nftMintCost - toUplines;
    state.prizePool = (state.prizePool || 0) + Math.floor(toPlatform * CONFIG.nftPrizePoolShare);
    const name = CONFIG.nftLicenseNames[state.nfts.length % CONFIG.nftLicenseNames.length];
    state.nfts = state.nfts || [];
    state.nfts.push({ id: 'nft_' + Date.now(), name, level: 1, mintedAt: Date.now() });
    saveState();
    renderNft();
    updateAllDmcBadges();
    renderLeaderboard();
    if (tg?.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
  }

  const NFT_TREE = {
    main: { label: 'NFT Main', share: 0.30, children: ['n1', 'n2', 'n3'] },
    n1: { label: 'NFT 1', share: 0.15, children: ['n1_1', 'n1_2', 'n1_3'] },
    n2: { label: 'NFT 2', share: 0.15, children: ['n2_1', 'n2_2', 'n2_3', 'n2_4'] },
    n3: { label: 'NFT 3', share: 0.15, children: ['n3_1', 'n3_2'] },
    n1_1: { label: '1.1', share: 0.05 },
    n1_2: { label: '1.2', share: 0.05, children: ['n1_2_1', 'n1_2_2'] },
    n1_3: { label: '1.3', share: 0.05 },
    n2_1: { label: '2.1', share: 0.05 },
    n2_2: { label: '2.2', share: 0.05 },
    n2_3: { label: '2.3', share: 0.05 },
    n2_4: { label: '2.4', share: 0.05 },
    n3_1: { label: '3.1', share: 0.05 },
    n3_2: { label: '3.2', share: 0.05 },
    n1_2_1: { label: '1.2.1', share: 0.025, children: ['n1_2_1_1', 'n1_2_1_2', 'n1_2_1_3'] },
    n1_2_2: { label: '1.2.2', share: 0.025 },
    n1_2_1_1: { label: '1.2.1.1', share: 0.025 },
    n1_2_1_2: { label: '1.2.1.2', share: 0.025 },
    n1_2_1_3: { label: '1.2.1.3', share: 0.025 },
  };

  function renderNft() {
    const dmcEl = document.getElementById('nft-dmc');
    if (dmcEl) dmcEl.textContent = state.dmc + ' DMC';
    const costEl = document.getElementById('nft-mint-cost');
    if (costEl) costEl.textContent = CONFIG.nftMintCost;
    const treeEl = document.getElementById('nft-tree');
    if (treeEl) {
      treeEl.innerHTML = '<div class="nft-tree-inner">' + Object.entries(NFT_TREE).map(([k, v]) =>
        `<div class="nft-tree-node" title="${v.label} ${(v.share * 100)}%">${v.label} (${(v.share * 100)}%)</div>`
      ).join('') + '</div>';
    }
    const myList = document.getElementById('nft-my-list');
    if (myList) {
      myList.innerHTML = '';
      (state.nfts || []).forEach(n => {
        const div = document.createElement('div');
        div.className = 'nft-my-item';
        div.textContent = n.name + ' (Lv.' + (n.level || 1) + ')';
        myList.appendChild(div);
      });
    }
  }
  const mintBtn = document.getElementById('btn-nft-mint');
  if (mintBtn && !mintBtn._bound) {
    mintBtn._bound = true;
    mintBtn.addEventListener('click', mintNft);
  }

  // ——— Рефералы ———
  function renderReferrals() {
    const input = document.getElementById('referral-link');
    const list = document.getElementById('referrals-list');
    if (input) input.value = (typeof window !== 'undefined' && window.Telegram?.WebApp?.initData ? 'https://t.me/YourBot/app?startapp=' + (state.referralCode || 'ref') : 'https://t.me/YourBot?start=' + (state.referralCode || 'ref'));
    const copyBtn = document.getElementById('btn-copy-ref');
    if (copyBtn && !copyBtn._bound) {
      copyBtn._bound = true;
      copyBtn.addEventListener('click', () => {
        if (input) {
          input.select();
          input.setSelectionRange(0, 99999);
          try { navigator.clipboard.writeText(input.value); } catch (_) { document.execCommand('copy'); }
        }
        if (tg?.HapticFeedback) tg.HapticFeedback.notificationOccurred('success');
      });
    }
    if (list) {
      list.innerHTML = '';
      (state.referrals || []).forEach(r => {
        const div = document.createElement('div');
        div.className = 'referral-item';
        div.textContent = (r.name || 'Игрок') + ' — доход: ' + (r.income || 0) + ' DMC';
        list.appendChild(div);
      });
      if ((state.referrals || []).length === 0) list.innerHTML = '<p class="hint">Пока никого нет. Поделись ссылкой!</p>';
    }
  }

  // ——— Достижения и лидерборд ———
  const ACHIEVEMENTS = [
    { id: 'first_100', name: 'Первые 100 DMC', check: () => state.totalEarned >= 100, reward: 50 },
    { id: 'first_house', name: 'Первый дом', check: () => (state.buildings || []).length >= 1, reward: 100 },
    { id: 'click_50', name: '50 кликов', check: () => state.totalClicks >= 50, reward: 25 },
    { id: 'nft_1', name: 'Первая NFT', check: () => (state.nfts || []).length >= 1, reward: 200 },
    { id: 'dmc_10k', name: '10 000 DMC', check: () => state.totalEarned >= 10000, reward: 500 },
  ];

  function checkAchievements() {
    ACHIEVEMENTS.forEach(a => {
      if (state.achievements.includes(a.id)) return;
      if (a.check()) {
        state.achievements = state.achievements || [];
        state.achievements.push(a.id);
        addDmc(a.reward, 'achievement');
        saveState();
      }
    });
  }

  function renderLeaderboard() {
    const list = document.getElementById('leaderboard-list');
    const achList = document.getElementById('achievements-list');
    const prizeEl = document.getElementById('prize-pool');
    if (prizeEl) prizeEl.textContent = (state.prizePool || 0) + ' DMC';
    const leaders = JSON.parse(localStorage.getItem('pyramid_leaderboard') || '[]');
    const me = { id: state.referralCode, dmc: state.totalEarned || 0, name: 'Вы' };
    const combined = [...leaders.filter(l => l.id !== me.id), me].sort((a, b) => (b.dmc || 0) - (a.dmc || 0)).slice(0, 10);
    try {
      localStorage.setItem('pyramid_leaderboard', JSON.stringify(combined));
    } catch (_) {}
    if (list) {
      const toShow = combined.length ? combined : [
        { name: 'Олигарх', dmc: 99999 },
        { name: 'Топфермер', dmc: 50000 },
      ];
      list.innerHTML = toShow.map((l, i) => `<div class="leader-row">${i + 1}. ${l.name}: ${l.dmc} DMC</div>`).join('');
    }
    if (achList) {
      achList.innerHTML = ACHIEVEMENTS.map(a => {
        const done = (state.achievements || []).includes(a.id);
        return `<div class="ach-item ${done ? 'done' : ''}">${done ? '✓' : '○'} ${a.name} ${done ? '+' + a.reward + ' DMC' : ''}</div>`;
      }).join('');
    }
  }

  // ——— Маркетплейс ———
  function renderMarketplace() {
    const dmcEl = document.getElementById('market-dmc');
    if (dmcEl) dmcEl.textContent = state.dmc + ' DMC';
    const sellList = document.getElementById('market-sell-list');
    const buyList = document.getElementById('market-buy-list');
    if (sellList) {
      sellList.innerHTML = '';
      (state.nfts || []).forEach(n => {
        const div = document.createElement('div');
        div.className = 'market-item';
        div.innerHTML = `${n.name} <button type="button" class="btn btn-primary btn-small">Выставить</button>`;
        sellList.appendChild(div);
      });
      if ((state.nfts || []).length === 0) sellList.innerHTML = '<p class="hint">Нет NFT для продажи</p>';
    }
    if (buyList) {
      const listings = state.marketplaceListings || [];
      buyList.innerHTML = listings.length ? listings.map(l => `<div class="market-item">${l.name} — ${l.price} DMC <button type="button" class="btn btn-primary btn-small">Купить</button></div>`).join('') : '<p class="hint">Нет объявлений</p>';
    }
  }

  // ——— Сбор по циклу ———
  document.getElementById('btn-collect-cycle')?.addEventListener('click', () => {
    const got = collectCycle();
    renderVillage();
    updateCycleTimer();
    updateAllDmcBadges();
    if (got > 0) alert('Собрано: ' + got + ' DMC');
  });

  // Вкладки магазина (один раз)
  document.getElementById('app').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab[data-tab]');
    if (!tab || !tab.closest('#screen-shop')) return;
    document.querySelectorAll('#screen-shop .tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('#screen-shop .shop-panel').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    const panel = document.getElementById('shop-' + tab.getAttribute('data-tab'));
    if (panel) panel.classList.add('active');
  });

  // ——— Инициализация ———
  loadState();
  if (tg) {
    tg.ready();
    tg.expand();
    if (tg.themeParams) {
      document.documentElement.style.setProperty('--tg-theme-bg-color', tg.themeParams.bg_color || '#1c1c1e');
      document.documentElement.style.setProperty('--tg-theme-text-color', tg.themeParams.text_color || '#ffffff');
      document.documentElement.style.setProperty('--tg-theme-hint-color', tg.themeParams.hint_color || '#8e8e93');
      document.documentElement.style.setProperty('--tg-theme-button-color', tg.themeParams.button_color || '#0a84ff');
      document.documentElement.style.setProperty('--tg-theme-button-text-color', tg.themeParams.button_text_color || '#ffffff');
      document.documentElement.style.setProperty('--tg-theme-secondary-bg-color', tg.themeParams.secondary_bg_color || '#2c2c2e');
    }
  }

  if (state.phase === 'onboarding') {
    renderOnboarding();
  } else {
    showScreen('village');
    renderVillage();
    startCycleTimer();
  }
  checkAchievements();
})();
