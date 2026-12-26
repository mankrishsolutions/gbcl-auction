/**
 * GBCL AUCTION DAY MANAGER - LOGIC ENGINE
 * Supports Bucket/Category Lists (Settings Sheet Synced),
 * Bucket-Isolated Auction Arena, and 3-Per-Row Bucket PDF Catalogs with Mobile & Age.
 */

const CONFIG = {
  WORKER_API_URL: 'https://gbcl-auction-api.mankrishsolutions.workers.dev',
  SHEET_ID: '1V8lK3fQ2Gq1b54y01vJ-9mYl_3rV9iC-8jA5mQ6nB8k'
};

const DEFAULT_BUCKETS = [
  'Batsman',
  'Middle Order Batsman',
  'Lower Order Batsman',
  'All Rounders',
  'Hard Hitter',
  'Bowlers'
];

let state = {
  players: [],
  teams: [],
  results: [],
  logs: [],
  buckets: [...DEFAULT_BUCKETS],
  activeBucket: '',
  arenaQueueStatus: 'PENDING',
  activePlayer: null
};

let lastAuctionAction = null;

// 0. BUILT-IN STAGE SOUND EFFECTS (NO MP3 FILES NEEDED)
let _auctionAudioCtx = null;

// 0. STAGE SOUND EFFECTS (CUSTOM MP3s WITH AUTO-FALLBACK)
const AUCTION_SFX = {
    SOLD: './sold.mp3',
    UNSOLD: './unsold.mp3'
};

let _auctionAudioCtx = null;

function playAuctionSound(type) {
    const filePath = AUCTION_SFX[type];
    if (filePath) {
        const audio = new Audio(filePath);
        audio.volume = 1.0;
        audio.currentTime = 0;
        audio.play().catch(() => {
            // Fallback to built-in synth if MP3 is missing or blocked
            playFallbackSynthSound(type);
        });
        return;
    }
    playFallbackSynthSound(type);
}

function playFallbackSynthSound(type) {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!_auctionAudioCtx) _auctionAudioCtx = new AudioCtx();
        if (_auctionAudioCtx.state === 'suspended') _auctionAudioCtx.resume();

        const ctx = _auctionAudioCtx;
        const now = ctx.currentTime;

        if (type === 'SOLD') {
            // Double Gavel Slam
            [0, 0.22].forEach((offset) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(160, now + offset);
                osc.frequency.exponentialRampToValueAtTime(42, now + offset + 0.14);
                gain.gain.setValueAtTime(0.95, now + offset);
                gain.gain.exponentialRampToValueAtTime(0.01, now + offset + 0.18);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + offset);
                osc.stop(now + offset + 0.2);
            });

            // Short synthesized applause burst + victory chord
            const bufferSize = ctx.sampleRate * 0.65;
            const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            const output = noiseBuffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) output[i] = Math.random() * 2 - 1;
            const noise = ctx.createBufferSource();
            noise.buffer = noiseBuffer;
            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 1100;
            const nGain = ctx.createGain();
            nGain.gain.setValueAtTime(0.01, now + 0.35);
            nGain.gain.linearRampToValueAtTime(0.35, now + 0.45);
            nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
            noise.connect(filter);
            filter.connect(nGain);
            nGain.connect(ctx.destination);
            noise.start(now + 0.35);

            [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                const start = now + 0.36 + i * 0.06;
                osc.frequency.setValueAtTime(freq, start);
                gain.gain.setValueAtTime(0.001, start);
                gain.gain.linearRampToValueAtTime(0.28, start + 0.04);
                gain.gain.exponentialRampToValueAtTime(0.001, start + 0.75);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(start);
                osc.stop(start + 0.8);
            });
        } else if (type === 'UNSOLD') {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(220, now);
            osc.frequency.linearRampToValueAtTime(110, now + 0.48);
            gain.gain.setValueAtTime(0.35, now);
            gain.gain.exponentialRampToValueAtTime(0.01, now + 0.52);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.55);
        }
    } catch (err) {
        console.warn('Audio playback skipped:', err);
    }
}

// 1. CELEBRATION HAMMER ANIMATION OVERLAY (SOLD / UNSOLD)
function triggerHammerAnimation(status, playerName, teamName, price) {
  const overlay = document.getElementById('hammerOverlay');
  const card = document.getElementById('hammerCard');
  const icon = document.getElementById('hammerIcon');
  const stamp = document.getElementById('hammerStamp');
  const pName = document.getElementById('hammerPlayerName');
  const subText = document.getElementById('hammerSubText');
  const arenaDeck = document.getElementById('arenaDeckCard');

  playAuctionSound(status);
  if (!overlay || !card) return;

  if (status === 'SOLD') {
    card.className = 'hammer-celebration-card';
    icon.innerText = '🔨';
    stamp.innerText = 'SOLD!';
    pName.innerText = playerName;
    subText.innerText = `Sold to ${teamName} for ₹${Number(price).toLocaleString()}`;
    
    if (arenaDeck) {
      arenaDeck.classList.add('flash-sold');
      setTimeout(() => arenaDeck.classList.remove('flash-sold'), 2200);
    }

    if (typeof confetti === 'function') {
      confetti({
        particleCount: 95,
        spread: 75,
        origin: { y: 0.6 },
        colors: ['#10b981', '#38bdf8', '#facc15', '#a855f7']
      });
    }
  } else {
    card.className = 'hammer-celebration-card unsold-mode';
    icon.innerText = '🚫';
    stamp.innerText = 'UNSOLD';
    pName.innerText = playerName;
    subText.innerText = 'Moved to Re-Auction Pool';

    if (arenaDeck) {
      arenaDeck.classList.add('flash-unsold');
      setTimeout(() => arenaDeck.classList.remove('flash-unsold'), 2200);
    }
  }

  overlay.classList.remove('hidden');

  setTimeout(() => {
    overlay.classList.add('hidden');
  }, 2100);
}

// 2. TOAST NOTIFICATION SYSTEM
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const icons = { sold: '🔨', unsold: '🚫', info: '✅', error: '⚠️' };
  const toast = document.createElement('div');
  toast.className = `toast-msg ${type}`;
  toast.innerHTML = `<span>${icons[type] || '🔔'}</span><span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// 3. LOG ACTIVITY HELPER
function logUserActivity(message, category = 'info') {
  const entry = {
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    message: message,
    category: category
  };
  state.logs.unshift(entry);
  renderUpdatesFeed();
}

// 4. API REQUEST WITH ROBUST PARSING
async function apiRequest(endpoint, method = 'GET', body = null) {
  const baseUrl = CONFIG.WORKER_API_URL.replace(/\/+$/, '');
  const url = endpoint.startsWith('?') ? `${baseUrl}/${endpoint}` : `${baseUrl}${endpoint}`;

  const options = {
    method: method,
    headers: { 'Content-Type': 'application/json' }
  };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`Worker HTTP ${response.status}`);
  return await response.json();
}

// 5. DIRECT GVZ FALLBACK
async function fetchSheetDirect(tabName) {
  const url = `https://docs.google.com/spreadsheets/d/${CONFIG.SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(tabName)}`;
  const res = await fetch(url);
  const txt = await res.text();
  const json = JSON.parse(txt.substring(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
  const headers = json.table.cols.map(c => (c && c.label) ? c.label.trim() : '');
  
  return json.table.rows.map(row => {
    let item = {};
    if (row && row.c) {
      row.c.forEach((cell, i) => {
        const col = headers[i];
        if (col) item[col] = cell && cell.v !== null && cell.v !== undefined ? cell.v : '';
      });
    }
    return item;
  });
}

// 6. MASTER DATA FETCHER
async function fetchInitialData() {
  setSyncStatus('syncing', 'Syncing...');

  let rawPlayers = [];
  let rawTeams = [];
  let rawLogs = [];
  let fetchedBuckets = null;

  try {
    const data = await apiRequest('?action=getInitialData');
    if (data && data.success) {
      rawPlayers = data.players || [];
      rawTeams = data.teams || [];
      rawLogs = data.logs || [];
      if (data.buckets && Array.isArray(data.buckets) && data.buckets.length > 0) {
        fetchedBuckets = data.buckets;
      }
    } else {
      throw new Error(data ? data.error : 'Empty response from worker');
    }
  } catch (workerErr) {
    console.warn('Worker API fallback to direct Sheet:', workerErr);
    try {
      const [p, t, s] = await Promise.all([
        fetchSheetDirect('Players'),
        fetchSheetDirect('Teams'),
        fetchSheetDirect('Settings').catch(() => [])
      ]);
      rawPlayers = p;
      rawTeams = t;
      const bRow = s.find(r => (r.Key || '').toString().trim().toLowerCase() === 'buckets');
      if (bRow && bRow.Value) {
        fetchedBuckets = bRow.Value.toString().split(',').map(x => x.trim()).filter(Boolean);
      }
    } catch (sheetErr) {
      console.error('All data sources failed:', sheetErr);
      setSyncStatus('error', 'Failed');
      showToast('Failed to load sheet data. Check connection.', 'error');
      return;
    }
  }

    state.players = rawPlayers.map(p => {
        // Map Role column strictly as the Player's Bucket
        const bucketRole = (p.Role || '').toString().trim() || 'Batsman';
        const playerCategory = (p.Category || 'Regular').toString().trim();
        const rawPayShot = (p.PaymentScreenshot || p['Payment Screenshot'] || '').toString().trim();
        return {
            ...p,
            PlayerID: p.PlayerID || '',
            PlayerName: p.PlayerName || '',
            Mobile: p.Mobile || '',
            BasePrice: Number(p.BasePrice || 0),
            SoldPrice: Number(p.SoldPrice || 0),
            Status: (p.Status || 'PENDING').toString().toUpperCase().trim(),
            Age: p.Age || '',
            Area: p.Area || '',
            Role: bucketRole,
            Category: playerCategory,
            BattingStyle: p.BattingStyle || 'Right Hand',
            BowlingStyle: p.BowlingStyle || 'None',
            PhotoURL: p.PhotoURL && p.PhotoURL !== '-' ? p.PhotoURL : '',
            PaymentScreenshot: rawPayShot && rawPayShot !== '-' ? rawPayShot : '',
            TShirtName: (p.TShirtName || p['T-Shirt Name'] || '').toString().trim(),
            TShirtSize: (p.TShirtSize || p['T-Shirt Size'] || '').toString().trim().toUpperCase(),
            TShirtNumber: (p.TShirtNumber || p['T-Shirt Number'] || '').toString().trim()
        };
    });

  state.teams = rawTeams.map(t => ({
    ...t,
    TeamID: t.TeamID || '',
    TeamName: t.TeamName || '',
    OwnerName: t.OwnerName || '',
    TotalPurse: Number(t.TotalPurse || 100000),
    LogoURL: t.LogoURL && t.LogoURL !== '-' ? t.LogoURL : '🏏'
  }));

  // Combine default/settings buckets + any Role values present in Players sheet
  const combinedBuckets = new Set(fetchedBuckets || DEFAULT_BUCKETS);
  state.players.forEach(p => {
    if (p.Role) {
      combinedBuckets.add(p.Role);
    }
  });
  state.buckets = Array.from(combinedBuckets);

  if (rawLogs.length > 0 && state.logs.length === 0) {
    state.logs = rawLogs.map(l => ({
      timestamp: l.Timestamp || l[1] || 'Synced',
      message: l.Details || l.Action || l[3] || 'Activity recorded',
      category: 'info'
    })).reverse();
  }

  populateBucketDropdowns();
  populateTeamDropdowns();
  renderPurseBar();
  renderTeamsLedgers();
  renderPlayerCardsGrid('upcoming');
  renderPlayerCardsGrid('sold');
  renderPlayerCardsGrid('unsold');
  renderUpdatesFeed();
  renderReportsSummary();

  // Refresh active bucket view if one is currently selected
  renderArenaBucketBoxes();
  if (state.activeBucket) {
    startBucketAuction(state.activeBucket, true);
  }

  setSyncStatus('online', 'Live');
}

// 7. POPULATE ALL BUCKET DROPDOWNS ACROSS APP
function populateBucketDropdowns() {
  const arenaSel = document.getElementById('arenaBucketSelect');
  const addPlayerSel = document.getElementById('newPlayerBucket');
  const ownerBucketSel = document.getElementById('ownerBucketSelect');
  const exportSel = document.getElementById('exportCatalogBucketSelect');
  const filterSelects = ['upcomingBucketFilter', 'soldBucketFilter', 'unsoldBucketFilter'];

  // Arena Bucket Selector
  if (arenaSel) {
    const prevVal = state.activeBucket;
    arenaSel.innerHTML = '<option value="">-- Select a Bucket to Start Auction --</option>';
    state.buckets.forEach(b => {
      const availCount = state.players.filter(p => p.Role.toLowerCase() === b.toLowerCase() && p.Status === 'PENDING').length;
      const totalCount = state.players.filter(p => p.Role.toLowerCase() === b.toLowerCase()).length;
      const opt = document.createElement('option');
      opt.value = b;
      opt.innerText = `${b} (${availCount} Available / ${totalCount} Total)`;
      arenaSel.appendChild(opt);
    });
    if (prevVal) arenaSel.value = prevVal;
  }

  const editPlayerSel = document.getElementById('editPlayerBucket');
  // Add Player, Edit Player & Owner Modal Dropdowns
  [addPlayerSel, editPlayerSel, ownerBucketSel].forEach(sel => {
    if (!sel) return;
    sel.innerHTML = '';
    state.buckets.forEach(b => {
      const opt = document.createElement('option');
      opt.value = b;
      opt.innerText = b;
      sel.appendChild(opt);
    });
  });

  // Reports Catalog Export Selector
  if (exportSel) {
    exportSel.innerHTML = `<option value="ALL">All Buckets Combined (${state.players.length} Players)</option>`;
    state.buckets.forEach(b => {
      const availCount = state.players.filter(p => p.Role.toLowerCase() === b.toLowerCase() && p.Status === 'PENDING').length;
      const totalCount = state.players.filter(p => p.Role.toLowerCase() === b.toLowerCase()).length;
      const opt = document.createElement('option');
      opt.value = b;
      opt.innerText = `${b} (${availCount} Available / ${totalCount} Total)`;
      exportSel.appendChild(opt);
    });
  }

  // Upcoming / Sold / Unsold Filter Dropdowns
  filterSelects.forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = sel.value || 'ALL';
    sel.innerHTML = '<option value="ALL">All Buckets</option>';
    state.buckets.forEach(b => {
      const opt = document.createElement('option');
      opt.value = b;
      opt.innerText = b;
      sel.appendChild(opt);
    });
    sel.value = prev;
  });
}

// 8. CLICKABLE BUCKET BOXES & ARENA PROCEEDINGS
function renderArenaBucketBoxes() {
  const grid = document.getElementById('arenaBucketBoxesGrid');
  if (!grid) return;
  grid.innerHTML = '';

  state.buckets.forEach(b => {
    const bPlayers = state.players.filter(p => p.Role.toLowerCase() === b.toLowerCase());
    const availCount = bPlayers.filter(p => p.Status === 'PENDING').length;
    const unsoldCount = bPlayers.filter(p => p.Status === 'UNSOLD').length;
    const soldCount = bPlayers.filter(p => p.Status === 'SOLD').length;
    const totalCount = bPlayers.length;
    const pct = totalCount > 0 ? Math.round((soldCount / totalCount) * 100) : 0;

    const card = document.createElement('div');
    card.className = `bucket-box-card ${availCount === 0 && totalCount > 0 ? 'completed' : ''}`;
    card.innerHTML = `
      <div class="bucket-box-top">
        <span class="bucket-box-name">${b}</span>
        <span class="bucket-box-badge">${availCount} available / ${totalCount} total</span>
      </div>
      <div class="purse-progress-track">
        <div class="purse-progress-fill" style="width:${pct}%"></div>
      </div>
      <div class="bucket-box-sub">
        <span style="color:var(--accent-green);">Sold: ${soldCount}</span>
        <span style="color:var(--accent-orange);">Unsold: ${unsoldCount}</span>
        <span style="color:var(--accent-blue);">Start →</span>
      </div>
    `;
    card.onclick = () => startBucketAuction(b, false);
    grid.appendChild(card);
  });
}

function showArenaBucketsGrid() {
  state.activeBucket = '';
  document.getElementById('arenaBucketsGridView')?.classList.remove('hidden');
  document.getElementById('arenaStageContainer')?.classList.add('hidden');
  renderArenaBucketBoxes();
}

function startBucketAuction(bucketName, keepCurrentPlayer = false) {
  state.activeBucket = bucketName;
  document.getElementById('arenaBucketsGridView')?.classList.add('hidden');
  document.getElementById('arenaStageContainer')?.classList.remove('hidden');

  const titleEl = document.getElementById('activeBucketTitle');
  if (titleEl) titleEl.innerText = `🗂️ ${bucketName}`;

  const bucketPlayers = state.players.filter(
    p => p.Role.toLowerCase() === bucketName.toLowerCase()
  );

  if (!keepCurrentPlayer) {
    state.arenaQueueStatus = 'PENDING';
  }
  updateBucketStatsBadges(bucketPlayers);
  renderArenaBucketQueue();

  if (
    keepCurrentPlayer &&
    state.activePlayer &&
    state.activePlayer.Role.toLowerCase() === bucketName.toLowerCase() &&
    state.activePlayer.Status === state.arenaQueueStatus
  ) {
    loadPlayerToStage(state.activePlayer.PlayerID);
  } else {
    const availableInBucket = bucketPlayers.filter(p => p.Status === 'PENDING');
    if (availableInBucket.length > 0) {
      loadPlayerToStage(availableInBucket[0].PlayerID);
    } else {
      clearStageCard('All Pending Players Completed in This Bucket!');
    }
  }
}

function updateBucketStatsBadges(bucketPlayers) {
  const pend = bucketPlayers.filter(p => p.Status === 'PENDING').length;
  const sold = bucketPlayers.filter(p => p.Status === 'SOLD').length;
  const unsold = bucketPlayers.filter(p => p.Status === 'UNSOLD').length;

  const elP = document.getElementById('bucketPendingBadge');
  const elS = document.getElementById('bucketSoldBadge');
  const elU = document.getElementById('bucketUnsoldBadge');

  if (elP) elP.innerText = `Pending: ${pend}`;
  if (elS) elS.innerText = `Sold: ${sold}`;
  if (elU) elU.innerText = `Unsold: ${unsold}`;
}

function setArenaQueueFilter(status) {
  state.arenaQueueStatus = status;
  renderArenaBucketQueue();

  const matching = state.players.filter(
    p => p.Role.toLowerCase() === state.activeBucket.toLowerCase() && p.Status === status
  );
  if (matching.length > 0) {
    loadPlayerToStage(matching[0].PlayerID);
  } else {
    clearStageCard(status === 'UNSOLD' ? 'No Unsold Players in This Bucket' : 'All Pending Players Completed in This Bucket!');
  }
}

function renderArenaBucketQueue() {
  const container = document.getElementById('arenaQueueList');
  const titleEl = document.getElementById('arenaQueueTitle');
  if (!container) return;
  container.innerHTML = '';

  if (titleEl) {
    titleEl.innerText = `${state.activeBucket} — ${state.arenaQueueStatus === 'UNSOLD' ? 'Unsold Re-Auction Pool' : 'Pending Queue'}`;
  }

  const list = state.players.filter(
    p => p.Role.toLowerCase() === state.activeBucket.toLowerCase() && p.Status === state.arenaQueueStatus
  );

  if (list.length === 0) {
    container.innerHTML = `<span style="font-size:0.8rem;color:var(--text-muted);padding:6px;">No ${state.arenaQueueStatus.toLowerCase()} players in "${state.activeBucket}" bucket.</span>`;
    return;
  }

  list.forEach(p => {
    const btn = document.createElement('button');
    btn.className = `queue-chip ${state.activePlayer && state.activePlayer.PlayerID === p.PlayerID ? 'active' : ''}`;
    btn.innerText = `#${p.PlayerID} ${p.PlayerName}`;
    btn.onclick = () => loadPlayerToStage(p.PlayerID);
    container.appendChild(btn);
  });
}

function clearStageCard(customMsg = 'No Available Players in This Bucket') {
  state.activePlayer = null;
  document.getElementById('stagePhoto').src = 'https://placehold.co/400x500/0a1128/38bdf8?text=Bucket+Complete';
  document.getElementById('stagePlayerID').innerText = 'ID: --';
  document.getElementById('stageCategory').innerText = 'Category: --';
  document.getElementById('stageName').innerText = customMsg;
  document.getElementById('stageRoleBadge').innerText = state.activeBucket || 'Bucket';
  document.getElementById('stageBasePrice').innerText = '₹0';
  document.getElementById('stageMobile').innerText = '--';
  document.getElementById('stageAge').innerText = '--';
  document.getElementById('stageArea').innerText = '--';
  document.getElementById('stageBatting').innerText = '--';
  document.getElementById('stageBowling').innerText = '--';
  const badge = document.getElementById('stageBadge');
  if (badge) {
    badge.innerText = 'DONE';
    badge.className = 'card-status-badge';
  }
}

// 9. STAGE CONTROLLER
function loadPlayerToStage(id) {
  const p = state.players.find(x => x.PlayerID.toString() === id.toString());
  if (!p) return;
  state.activePlayer = p;

  const photoEl = document.getElementById('stagePhoto');
  if (photoEl) photoEl.src = p.PhotoURL || `https://placehold.co/400x500/0a1128/38bdf8?text=${encodeURIComponent(p.PlayerName)}`;
  
  document.getElementById('stagePlayerID').innerText = `ID: #${p.PlayerID}`;
  document.getElementById('stageCategory').innerText = `Category: ${p.Category}`;
  document.getElementById('stageName').innerText = p.PlayerName;
  document.getElementById('stageRoleBadge').innerText = p.Role;
  document.getElementById('stageBasePrice').innerText = `₹${p.BasePrice.toLocaleString()}`;
  document.getElementById('stageMobile').innerText = p.Mobile || '--';
  document.getElementById('stageAge').innerText = p.Age ? `${p.Age} Yrs` : '--';
  document.getElementById('stageArea').innerText = p.Area || 'N/A';
  document.getElementById('stageBatting').innerText = p.BattingStyle || '--';
  document.getElementById('stageBowling').innerText = p.BowlingStyle || '--';

  const badge = document.getElementById('stageBadge');
  if (badge) {
    badge.innerText = p.Status;
    badge.className = `card-status-badge ${p.Status === 'SOLD' ? 'sold' : p.Status === 'UNSOLD' ? 'unsold' : ''}`;
  }

  document.getElementById('stageSoldPrice').value = p.SoldPrice > 0 ? p.SoldPrice : p.BasePrice;
  document.getElementById('stageTeamSelect').value = p.SoldTeamID || '';

  updateSelectedTeamInfo();
  renderArenaBucketQueue();
}

function updateSelectedTeamInfo() {
  const select = document.getElementById('stageTeamSelect');
  const label = document.getElementById('stageOwnerLabel');
  if (!select || !label) return;

  const team = state.teams.find(t => t.TeamID.toString() === select.value.toString());
  label.innerText = team ? `Owner: ${team.OwnerName}` : 'Owner: --';
}

// 10. RECORD AUCTION (WITH HAMMER CELEBRATION ANIMATION & NOTIFICATIONS)
async function recordAuction(status) {
  if (!state.activePlayer) {
    showToast('Please select a player first.', 'error');
    return;
  }

  const p = state.activePlayer;
  const teamSelect = document.getElementById('stageTeamSelect');
  const priceInput = document.getElementById('stageSoldPrice');
  const btnSold = document.getElementById('btnMarkSold');
  const btnUnsold = document.getElementById('btnMarkUnsold');
  const banner = document.getElementById('hammerResultBanner');

  const teamId = teamSelect ? teamSelect.value : '';
  const soldPrice = priceInput ? Number(priceInput.value) : 0;

  if (status === 'SOLD' && !teamId) {
    showToast('Please choose a purchasing team before marking SOLD!', 'error');
    return;
  }

  const team = state.teams.find(t => t.TeamID.toString() === teamId.toString());
  const teamName = team ? team.TeamName : '';

  if (status === 'SOLD' && team) {
    const spent = state.players.filter(x => x.SoldTeamID.toString() === teamId.toString() && x.PlayerID !== p.PlayerID)
                               .reduce((sum, cur) => sum + Number(cur.SoldPrice || 0), 0);
    const rem = team.TotalPurse - spent;
    if (soldPrice > rem) {
      if (!confirm(`Warning: ${teamName} only has ₹${rem.toLocaleString()} left. Proceed anyway?`)) return;
    }
  }

  btnSold.disabled = true;
  btnUnsold.disabled = true;
  if (status === 'SOLD') btnSold.innerText = '⏳ Processing Sale...';
  else btnUnsold.innerText = '⏳ Marking Unsold...';
  setSyncStatus('syncing', 'Saving...');

    // Save snapshot for Undo
    lastAuctionAction = {
        playerID: p.PlayerID,
        playerName: p.PlayerName,
        role: p.Role,
        prevStatus: p.Status,
        prevTeamID: p.SoldTeamID || '',
        prevSoldPrice: Number(p.SoldPrice || 0),
        prevQueueStatus: state.arenaQueueStatus
    };
    const undoBtn = document.getElementById('btnUndoAuction');
    if (undoBtn) undoBtn.classList.remove('hidden');

  p.Status = status;
  p.SoldTeamID = status === 'SOLD' ? teamId : '';
  p.SoldPrice = status === 'SOLD' ? soldPrice : 0;

  triggerHammerAnimation(status, p.PlayerName, teamName, soldPrice);

  const logMessage = status === 'SOLD'
    ? `🔨 [${p.Category}] #${p.PlayerID} ${p.PlayerName} SOLD TO ${teamName} for ₹${soldPrice.toLocaleString()}`
    : `🚫 [${p.Category}] #${p.PlayerID} ${p.PlayerName} marked UNSOLD`;

  logUserActivity(logMessage, status === 'SOLD' ? 'sold' : 'unsold');

  if (banner) {
    banner.className = `hammer-banner ${status === 'SOLD' ? 'sold' : 'unsold'}`;
    banner.innerText = logMessage;
  }
  showToast(logMessage, status === 'SOLD' ? 'sold' : 'unsold');

  // Update bucket stats & immediately remove the SOLD/UNSOLD player from the Arena stage
  const bucketPlayers = state.players.filter(x => x.Role.toLowerCase() === state.activeBucket.toLowerCase());
  populateBucketDropdowns();
  renderArenaBucketBoxes();
  updateBucketStatsBadges(bucketPlayers);
  renderArenaBucketQueue();
  renderPurseBar();
  renderTeamsLedgers();
  renderPlayerCardsGrid('upcoming');
  renderPlayerCardsGrid('sold');
  renderPlayerCardsGrid('unsold');
  renderReportsSummary();

  // Advance to the next remaining player in the active queue (PENDING or UNSOLD re-auction), never keeping the just-sold/unsold player on stage
  const nextAvailable = bucketPlayers.find(x => x.Status === state.arenaQueueStatus);
  if (nextAvailable) {
    loadPlayerToStage(nextAvailable.PlayerID);
  } else {
    clearStageCard(
      state.arenaQueueStatus === 'UNSOLD'
        ? 'All Re-Auction Players Completed in This Bucket!'
        : 'All Pending Players Completed in This Bucket!'
    );
  }

  try {
    await apiRequest('', 'POST', {
      action: 'recordAuctionResult',
      payload: {
        playerID: p.PlayerID,
        playerName: p.PlayerName,
        status: status,
        teamID: teamId,
        teamName: teamName,
        soldPrice: soldPrice
      }
    });
    setSyncStatus('online', 'Saved');
  } catch (err) {
    console.error(err);
    setSyncStatus('error', 'Sync Failed');
    showToast('Saved locally, but sheet sync failed. Click refresh later.', 'error');
  } finally {
    btnSold.disabled = false;
    btnUnsold.disabled = false;
    btnSold.innerText = '🔨 SOLD';
    btnUnsold.innerText = '🚫 Mark UNSOLD';
  }
}

// 11. RENDER PLAYER CARDS GRIDS (FILTERED BY BUCKET)
function renderPlayerCardsGrid(type) {
    const targetGrid = document.getElementById(`${type}Grid`);
    const totalBadge = document.getElementById(`${type}TotalCount`);
    const bucketFilterEl = document.getElementById(`${type}BucketFilter`);
    if (!targetGrid) return;

    const selectedBucket = bucketFilterEl ? bucketFilterEl.value : 'ALL';

    let list = [];
    if (type === 'sold') list = state.players.filter(p => p.Status === 'SOLD');
    else if (type === 'unsold') list = state.players.filter(p => p.Status === 'UNSOLD');
    else if (type === 'upcoming') list = state.players.filter(p => p.Status === 'PENDING');

    if (selectedBucket && selectedBucket !== 'ALL') {
        list = list.filter(p => p.Role.toLowerCase() === selectedBucket.toLowerCase());
    }

    if (totalBadge) totalBadge.innerText = `Total : ${list.length}`;
    targetGrid.innerHTML = '';

    list.forEach((p, idx) => {
        const team = state.teams.find(t => t.TeamID.toString() === p.SoldTeamID.toString());
        const card = document.createElement('div');
        card.className = `player-mini-card ${type === 'sold' ? 'card-sold' : type === 'unsold' ? 'card-unsold' : ''}`;
        card.style.animationDelay = `${Math.min(idx * 0.04, 0.4)}s`;

        const receiptBtn = p.PaymentScreenshot
            ? `<a href="${p.PaymentScreenshot}" target="_blank" rel="noopener noreferrer" class="btn-card-edit" style="text-decoration:none;" onclick="event.stopPropagation();" title="View Payment Screenshot">🧾 Receipt</a>`
            : '';

        card.innerHTML = `
      <span class="badge-number">#${p.PlayerID}</span>
      <img src="${p.PhotoURL || `https://placehold.co/100x100/0a1128/38bdf8?text=${encodeURIComponent(p.PlayerName)}`}" class="card-avatar" alt="${p.PlayerName}" />
      <div class="card-info">
        <div class="card-top-row">
          <span class="card-player-name">${p.PlayerName}</span>
          <span class="card-role-tag">${p.Role}</span>
        </div>
        <div class="card-subtext">📱 ${p.Mobile || '--'} • 🎂 ${p.Age ? p.Age + 'y' : '--'} • ${p.Area || ''}</div>
        <div class="card-bottom-row">
          <span class="card-points">${p.Status === 'SOLD' ? '₹' + p.SoldPrice.toLocaleString() : 'Base: ₹' + p.BasePrice.toLocaleString()}</span>
          <span class="card-team-name">${team ? renderLogoHTML(team.LogoURL, 16) + ' ' + team.TeamName : 'Available'}</span>
        </div>
        <div class="card-actions-bar">
          ${receiptBtn}
          <button type="button" class="btn-card-edit" onclick="event.stopPropagation(); openEditPlayerModal('${p.PlayerID}')">✏️ Edit</button>
          <button type="button" class="btn-card-del" onclick="event.stopPropagation(); deletePlayerRecord('${p.PlayerID}')">🗑️ Delete</button>
        </div>
      </div>
    `;

        card.onclick = () => {
            if (p.Status === 'SOLD') {
                showToast(`${p.PlayerName} is already SOLD!`, 'info');
                return;
            }
            // Open Arena directly on this player's bucket & queue status
            state.activeBucket = p.Role;
            state.arenaQueueStatus = p.Status === 'UNSOLD' ? 'UNSOLD' : 'PENDING';
            navigateTab('arena');
            startBucketAuction(p.Role, true);
            loadPlayerToStage(p.PlayerID);
        };

        targetGrid.appendChild(card);
    });
}

function filterPlayerGrid(type) {
  const input = document.getElementById(`${type}Search`);
  if (!input) return;
  const query = input.value.toLowerCase();
  const cards = document.getElementById(`${type}Grid`)?.getElementsByClassName('player-mini-card') || [];
  Array.from(cards).forEach(card => {
    card.style.display = card.innerText.toLowerCase().includes(query) ? 'flex' : 'none';
  });
}

// 12. RENDER COMPACT TEAM BOXES & POPUP SQUAD LIST
function renderTeamsLedgers() {
  const grid = document.getElementById('teamsCardGrid');
  if (!grid) return;
  grid.innerHTML = '';

  state.teams.forEach(t => {
    const squad = state.players.filter(p => p.SoldTeamID.toString() === t.TeamID.toString());
    const used = squad.reduce((acc, p) => acc + Number(p.SoldPrice || 0), 0);
    const balance = t.TotalPurse - used;

    const box = document.createElement('div');
    box.className = 'team-box-tile';
    box.innerHTML = `
      <div class="team-box-logo">${renderLogoHTML(t.LogoURL, 54)}</div>
      <div class="team-box-name">${t.TeamName}</div>
      <div class="team-box-owner">Owner: ${t.OwnerName}</div>
      <div class="team-box-footer">
        <span style="color:var(--accent-blue);">${squad.length} Players</span>
        <span style="color:var(--accent-green);">Rem: ₹${balance.toLocaleString()}</span>
      </div>
      <div class="card-actions-bar" style="width:100%;">
        <button type="button" class="btn-card-edit" onclick="event.stopPropagation(); openEditTeamModal('${t.TeamID}')">✏️ Edit / Logo</button>
      </div>
    `;
    box.onclick = () => openTeamSquadPopup(t.TeamID);
    grid.appendChild(box);
  });
}

function openTeamSquadPopup(teamId) {
  const t = state.teams.find(x => x.TeamID.toString() === teamId.toString());
  if (!t) return;

  const squad = state.players.filter(p => p.SoldTeamID.toString() === t.TeamID.toString());
  const used = squad.reduce((acc, p) => acc + Number(p.SoldPrice || 0), 0);
  const balance = t.TotalPurse - used;

  const headEl = document.getElementById('squadModalHeaderTitle');
  if (headEl) {
    headEl.innerHTML = `
      ${renderLogoHTML(t.LogoURL, 34)}
      <div>
        <h3 style="margin:0;font-size:1.05rem;">${t.TeamName}</h3>
        <span style="font-size:0.74rem;color:var(--accent-blue);font-weight:700;">Owner: ${t.OwnerName}</span>
      </div>
    `;
  }

  const metricsEl = document.getElementById('squadModalMetrics');
  if (metricsEl) {
    metricsEl.innerHTML = `
      <div class="metric-item">
        <span class="val blue">₹${(t.TotalPurse / 100000).toFixed(2)}L</span>
        <span class="lbl">PURSE</span>
      </div>
      <div class="metric-item">
        <span class="val pink">₹${(used / 100000).toFixed(2)}L</span>
        <span class="lbl">USED</span>
      </div>
      <div class="metric-item">
        <span class="val green">₹${balance.toLocaleString()}</span>
        <span class="lbl">BALANCE</span>
      </div>
      <div class="metric-item">
        <span class="val">${squad.length}/13</span>
        <span class="lbl">PLAYERS</span>
      </div>
    `;
  }

  const listEl = document.getElementById('squadModalPlayersList');
  if (listEl) {
    if (squad.length === 0) {
      listEl.innerHTML = '<div class="roster-row" style="color:var(--text-muted);justify-content:center;padding:18px;">No players acquired yet</div>';
    } else {
      listEl.innerHTML = squad.map((p, idx) => `
        <div class="roster-row">
          <div style="display:flex;align-items:center;gap:8px;">
            <img src="${p.PhotoURL || `https://placehold.co/60x60/0a1128/38bdf8?text=${encodeURIComponent(p.PlayerName[0] || 'P')}`}" style="width:32px;height:32px;border-radius:6px;object-fit:cover;" />
            <span>${idx + 1}. <strong>${p.PlayerName}</strong> <span style="color:var(--text-muted);font-size:0.72rem;">(${p.Role})</span></span>
          </div>
          <span class="roster-price-badge">₹${Number(p.SoldPrice).toLocaleString()}</span>
        </div>
      `).join('');
    }
  }

  openModal('modalTeamSquad');
}

// 13. RENDER LIVE UPDATES TIMELINE
function renderUpdatesFeed() {
  const feed = document.getElementById('updatesTimeline');
  if (!feed) return;
  feed.innerHTML = '';

  if (state.logs.length === 0) {
    feed.innerHTML = '<div class="update-entry"><div class="update-text">No auction activity logged yet. Start bidding or add teams/players!</div></div>';
    return;
  }

  state.logs.forEach((log) => {
    const entry = document.createElement('div');
    entry.className = `update-entry ${log.category || 'info'}`;
    entry.innerHTML = `
      <div class="update-text">${log.message}</div>
      <div class="update-time">${log.timestamp}</div>
    `;
    feed.appendChild(entry);
  });
}

// 14. RENDER REPORTS ANALYTICS & BUCKET + TEAM TABLES
function renderReportsSummary() {
  const total = state.players.length;
  const sold = state.players.filter(p => p.Status === 'SOLD');
  const unsold = state.players.filter(p => p.Status === 'UNSOLD');
  const totalSpent = sold.reduce((sum, p) => sum + Number(p.SoldPrice || 0), 0);

  const elTotal = document.getElementById('repTotalPlayers');
  const elSold = document.getElementById('repSoldPlayers');
  const elUnsold = document.getElementById('repUnsoldPlayers');
  const elSpent = document.getElementById('repTotalSpent');

  if (elTotal) elTotal.innerText = total;
  if (elSold) elSold.innerText = sold.length;
  if (elUnsold) elUnsold.innerText = unsold.length;
  if (elSpent) elSpent.innerText = `₹${totalSpent.toLocaleString()}`;

  // Bucket Breakdown Table
  const bBody = document.getElementById('reportBucketsTableBody');
  if (bBody) {
    bBody.innerHTML = '';
    state.buckets.forEach(b => {
      const bPlayers = state.players.filter(p => p.Role.toLowerCase() === b.toLowerCase());
      const bPend = bPlayers.filter(p => p.Status === 'PENDING').length;
      const bSold = bPlayers.filter(p => p.Status === 'SOLD').length;
      const bUnsold = bPlayers.filter(p => p.Status === 'UNSOLD').length;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${b}</strong></td>
        <td>${bPlayers.length}</td>
        <td style="color:#38bdf8;font-weight:700;">${bPend}</td>
        <td style="color:#10b981;font-weight:700;">${bSold}</td>
        <td style="color:#f97316;font-weight:700;">${bUnsold}</td>
      `;
      bBody.appendChild(tr);
    });
  }

  // Teams Breakdown Table
  const tbody = document.getElementById('reportTeamsTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  state.teams.forEach(t => {
    const squad = state.players.filter(p => p.SoldTeamID.toString() === t.TeamID.toString());
    const used = squad.reduce((sum, p) => sum + Number(p.SoldPrice || 0), 0);
    const rem = t.TotalPurse - used;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${renderLogoHTML(t.LogoURL, 22)} ${t.TeamName}</strong></td>
      <td>${t.OwnerName}</td>
      <td>${squad.length} Players</td>
      <td>₹${t.TotalPurse.toLocaleString()}</td>
      <td style="color:#f43f5e;font-weight:700;">₹${used.toLocaleString()}</td>
      <td style="color:#10b981;font-weight:800;">₹${rem.toLocaleString()}</td>
    `;
    tbody.appendChild(tr);
  });
}

// 15. PURSE BAR & DEDICATED PURSES POPUP
function renderPurseBar() {
  const pill = document.getElementById('purseSummaryPill');
  if (pill) {
    pill.innerText = `${state.teams.length} Teams`;
  }
  renderPursesPopupContent();
}

function openPursesModal() {
  renderPursesPopupContent();
  openModal('modalPurses');
}

function renderPursesPopupContent() {
    const container = document.getElementById('pursesPopupList');
    if (!container) return;
    container.innerHTML = '';

    if (state.teams.length === 0) {
        container.innerHTML = '<p style="color:var(--text-muted);font-size:0.85rem;">No teams added yet.</p>';
        return;
    }

    // Config: adjust if your squad limit or minimum base price changes
    const MAX_SQUAD_SIZE = 13;
    const MIN_BASE_PRICE = 1000;

    // Enforce grid layout directly on the container
    container.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:10px;max-height:65vh;overflow-y:auto;padding:4px 2px;';

    state.teams.forEach(t => {
        const bought = state.players.filter(p => p.SoldTeamID.toString() === t.TeamID.toString());
        const spent = bought.reduce((sum, p) => sum + Number(p.SoldPrice || 0), 0);
        const rem = t.TotalPurse - spent;
        const remPct = t.TotalPurse > 0 ? Math.max(0, Math.min(100, Math.round((rem / t.TotalPurse) * 100))) : 0;

        // Calculate remaining slots needed & Max Safe Bid
        const slotsLeft = Math.max(0, MAX_SQUAD_SIZE - bought.length);
        const reserveForOthers = slotsLeft > 1 ? (slotsLeft - 1) * MIN_BASE_PRICE : 0;
        const maxSafeBid = slotsLeft > 0 ? Math.max(0, rem - reserveForOthers) : 0;

        const card = document.createElement('div');
        card.className = 'purse-popup-card';
        card.style.cssText = 'background:rgba(19,34,74,0.95);border:1px solid rgba(56,189,248,0.35);border-top:3px solid #10b981;border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px;box-shadow:0 4px 12px rgba(0,0,0,0.3);';

        card.innerHTML = `
      <div style="font-size:0.86rem;font-weight:900;color:#f8fafc;display:flex;align-items:center;gap:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${t.TeamName}">
        ${renderLogoHTML(t.LogoURL, 22)}
        <span>${t.TeamName}</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;">
        <div style="background:#060b19;border:1px solid rgba(56,189,248,0.25);border-radius:7px;padding:5px 2px;text-align:center;">
          <span style="display:block;font-size:0.55rem;color:#94a3b8;text-transform:uppercase;font-weight:700;">Plyrs</span>
          <span style="display:block;font-size:0.74rem;font-weight:900;color:#38bdf8;margin-top:2px;">${bought.length}/${MAX_SQUAD_SIZE}</span>
        </div>
        <div style="background:#060b19;border:1px solid rgba(56,189,248,0.25);border-radius:7px;padding:5px 2px;text-align:center;">
          <span style="display:block;font-size:0.55rem;color:#94a3b8;text-transform:uppercase;font-weight:700;">Used</span>
          <span style="display:block;font-size:0.74rem;font-weight:900;color:#f43f5e;margin-top:2px;">₹${(spent / 1000).toFixed(1)}k</span>
        </div>
        <div style="background:#060b19;border:1px solid rgba(56,189,248,0.25);border-radius:7px;padding:5px 2px;text-align:center;">
          <span style="display:block;font-size:0.55rem;color:#94a3b8;text-transform:uppercase;font-weight:700;">Rem</span>
          <span style="display:block;font-size:0.74rem;font-weight:900;color:#10b981;margin-top:2px;">₹${(rem / 1000).toFixed(1)}k</span>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
        <div style="background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);border-radius:7px;padding:5px 4px;text-align:center;">
          <span style="display:block;font-size:0.55rem;color:#fbbf24;text-transform:uppercase;font-weight:700;">Slots Needed</span>
          <span style="display:block;font-size:0.76rem;font-weight:900;color:#fde68a;margin-top:1px;">${slotsLeft}</span>
        </div>
        <div style="background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.35);border-radius:7px;padding:5px 4px;text-align:center;">
          <span style="display:block;font-size:0.55rem;color:#38bdf8;text-transform:uppercase;font-weight:700;">Max Safe Bid</span>
          <span style="display:block;font-size:0.76rem;font-weight:900;color:#e0f2fe;margin-top:1px;">₹${maxSafeBid.toLocaleString()}</span>
        </div>
      </div>
      <div style="width:100%;height:5px;background:rgba(148,163,184,0.2);border-radius:5px;overflow:hidden;">
        <div style="height:100%;width:${remPct}%;background:linear-gradient(90deg,#10b981,#38bdf8);border-radius:5px;"></div>
      </div>
    `;
        container.appendChild(card);
    });
}

// Helper to render either an image URL or emoji for Team Logo
function renderLogoHTML(logoVal, size = 32) {
  if (logoVal && (logoVal.startsWith('http://') || logoVal.startsWith('https://') || logoVal.startsWith('./') || logoVal.startsWith('data:'))) {
    return `<img src="${logoVal}" alt="Logo" style="width:${size}px;height:${size}px;border-radius:6px;object-fit:cover;vertical-align:middle;" />`;
  }
  return `<span>${logoVal || '🏏'}</span>`;
}

// 16. ADD PLAYER & PHOTO COMPRESSION
function openAddPlayerModal() {
  document.getElementById('formAddPlayer').reset();
  document.getElementById('newPlayerPhotoPreview').classList.add('hidden');
  const nextId = state.players.length > 0 ? Math.max(...state.players.map(p => Number(p.PlayerID) || 0)) + 1 : 1;
  document.getElementById('newPlayerID').value = nextId;
  openModal('modalAddPlayer');
}

async function compressPhoto(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width, height = img.height;
        const MAX = 400;
        if (width > height && width > MAX) {
          height = Math.round((height * MAX) / width);
          width = MAX;
        } else if (height > MAX) {
          width = Math.round((width * MAX) / height);
          height = MAX;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.75));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function previewPlayerImage(input) {
  const preview = document.getElementById('newPlayerPhotoPreview');
  if (input.files && input.files[0]) {
    const reader = new FileReader();
    reader.onload = (e) => {
      preview.src = e.target.result;
      preview.classList.remove('hidden');
    };
    reader.readAsDataURL(input.files[0]);
  }
}

function previewOwnerImage(input) {
  const preview = document.getElementById('ownerPhotoPreview');
  if (input.files && input.files[0]) {
    const reader = new FileReader();
    reader.onload = (e) => {
      preview.src = e.target.result;
      preview.classList.remove('hidden');
    };
    reader.readAsDataURL(input.files[0]);
  }
}

async function submitNewPlayer(e) {
  e.preventDefault();
  const btn = document.getElementById('btnSavePlayer');
  btn.disabled = true;
  btn.innerText = '⏳ Saving to Drive & Sheet...';
  setSyncStatus('syncing', 'Saving...');

  const fileInput = document.getElementById('newPlayerPhotoFile');
  let imageBase64 = '';
  let imageName = '';

  if (fileInput.files && fileInput.files[0]) {
    imageName = fileInput.files[0].name;
    imageBase64 = await compressPhoto(fileInput.files[0]);
  }

  const selectedBucket = document.getElementById('newPlayerBucket').value;
  const selectedCategory = document.getElementById('newPlayerCategory')?.value || 'Regular';

  const payload = {
    playerID: document.getElementById('newPlayerID').value.trim(),
    playerName: document.getElementById('newPlayerName').value.trim(),
    mobile: document.getElementById('newPlayerMobile').value.trim(),
    age: document.getElementById('newPlayerAge').value,
    area: document.getElementById('newPlayerArea').value.trim(),
    basePrice: Number(document.getElementById('newPlayerBasePrice').value),
    role: selectedBucket,
    category: selectedCategory,
    battingStyle: document.getElementById('newPlayerBatting').value,
    bowlingStyle: document.getElementById('newPlayerBowling').value.trim(),
    imageBase64: imageBase64,
    imageName: imageName,
    imageType: 'image/jpeg'
  };

  try {
    const res = await apiRequest('', 'POST', { action: 'addPlayer', payload: payload });
    if (!res.success) throw new Error(res.error || 'Server error');

    const msg = `👤 Player Added: #${payload.playerID} ${payload.playerName} in Bucket [${selectedBucket}] (Base: ₹${payload.basePrice.toLocaleString()})`;
    logUserActivity(msg, 'player');
    showToast(msg, 'info');

    closeModal('modalAddPlayer');
    await fetchInitialData();
  } catch (err) {
    showToast('Failed to save player: ' + err.message, 'error');
    setSyncStatus('error', 'Failed');
  } finally {
    btn.disabled = false;
    btn.innerText = 'Save Player';
  }
}

// EDIT & DELETE PLAYER HANDLERS
function previewEditPlayerImage(input) {
  const preview = document.getElementById('editPlayerPhotoPreview');
  if (input.files && input.files[0]) {
    const reader = new FileReader();
    reader.onload = (e) => {
      preview.src = e.target.result;
      preview.classList.remove('hidden');
    };
    reader.readAsDataURL(input.files[0]);
  }
}

function openEditPlayerModal(playerId) {
  const p = state.players.find(x => x.PlayerID.toString() === playerId.toString());
  if (!p) return;

  populateBucketDropdowns();
  document.getElementById('formEditPlayer').reset();
  document.getElementById('editOriginalPlayerID').value = p.PlayerID;
  document.getElementById('editPlayerID').value = p.PlayerID;
  document.getElementById('editPlayerName').value = p.PlayerName;
  document.getElementById('editPlayerBucket').value = p.Role;
  document.getElementById('editPlayerCategory').value = p.Category || 'Regular';
  document.getElementById('editPlayerBasePrice').value = p.BasePrice;
  document.getElementById('editPlayerArea').value = p.Area || '';
  document.getElementById('editPlayerMobile').value = p.Mobile || '';
  document.getElementById('editPlayerAge').value = p.Age || '';
  document.getElementById('editPlayerBatting').value = p.BattingStyle || 'Right Hand';
  document.getElementById('editPlayerBowling').value = p.BowlingStyle || 'None';

  const preview = document.getElementById('editPlayerPhotoPreview');
  if (p.PhotoURL) {
    preview.src = p.PhotoURL;
    preview.classList.remove('hidden');
  } else {
    preview.classList.add('hidden');
  }

  openModal('modalEditPlayer');
}

async function submitEditPlayer(e) {
  e.preventDefault();
  const btn = document.getElementById('btnUpdatePlayer');
  btn.disabled = true;
  btn.innerText = '⏳ Updating...';
  setSyncStatus('syncing', 'Updating...');

  const fileInput = document.getElementById('editPlayerPhotoFile');
  let imageBase64 = '';
  let imageName = '';

  if (fileInput.files && fileInput.files[0]) {
    imageName = fileInput.files[0].name;
    imageBase64 = await compressPhoto(fileInput.files[0]);
  }

  const payload = {
    originalPlayerID: document.getElementById('editOriginalPlayerID').value.trim(),
    playerID: document.getElementById('editPlayerID').value.trim(),
    playerName: document.getElementById('editPlayerName').value.trim(),
    role: document.getElementById('editPlayerBucket').value,
    category: document.getElementById('editPlayerCategory').value,
    basePrice: Number(document.getElementById('editPlayerBasePrice').value),
    area: document.getElementById('editPlayerArea').value.trim(),
    mobile: document.getElementById('editPlayerMobile').value.trim(),
    age: document.getElementById('editPlayerAge').value,
    battingStyle: document.getElementById('editPlayerBatting').value,
    bowlingStyle: document.getElementById('editPlayerBowling').value.trim(),
    imageBase64: imageBase64,
    imageName: imageName,
    imageType: 'image/jpeg'
  };

  try {
    const res = await apiRequest('', 'POST', { action: 'editPlayer', payload: payload });
    if (!res.success) throw new Error(res.error || 'Update failed');

    const msg = `✏️ Player Updated: #${payload.playerID} ${payload.playerName} (${payload.role})`;
    logUserActivity(msg, 'player');
    showToast(msg, 'info');

    closeModal('modalEditPlayer');
    await fetchInitialData();
  } catch (err) {
    showToast('Failed to update player: ' + err.message, 'error');
    setSyncStatus('error', 'Failed');
  } finally {
    btn.disabled = false;
    btn.innerText = 'Update Player';
  }
}

async function deletePlayerRecord(playerId) {
  const p = state.players.find(x => x.PlayerID.toString() === playerId.toString());
  if (!p) return;

  if (!confirm(`Are you sure you want to permanently delete #${p.PlayerID} ${p.PlayerName}?`)) {
    return;
  }

  setSyncStatus('syncing', 'Deleting...');
  try {
    const res = await apiRequest('', 'POST', {
      action: 'deletePlayer',
      payload: { playerID: p.PlayerID }
    });
    if (!res.success) throw new Error(res.error || 'Delete failed');

    const msg = `🗑️ Player Deleted: #${p.PlayerID} ${p.PlayerName}`;
    logUserActivity(msg, 'unsold');
    showToast(msg, 'unsold');

    await fetchInitialData();
  } catch (err) {
    showToast('Failed to delete player: ' + err.message, 'error');
    setSyncStatus('error', 'Failed');
  }
}


// 17. ADD TEAM + OPTIONAL PLAYING OWNER DIRECT ASSIGNMENT
function openAddTeamModal() {
  document.getElementById('formAddTeam').reset();
  document.getElementById('playingOwnerFields').classList.add('hidden');
  document.getElementById('ownerPhotoPreview').classList.add('hidden');
  document.getElementById('newTeamLogoPreview')?.classList.add('hidden');
  
  const nextTeamId = state.teams.length > 0 ? Math.max(...state.teams.map(t => Number(t.TeamID) || 0)) + 1 : 1;
  const nextPlayerId = state.players.length > 0 ? Math.max(...state.players.map(p => Number(p.PlayerID) || 0)) + 1 : 1;
  
  document.getElementById('newTeamID').value = nextTeamId;
  document.getElementById('ownerPlayerID').value = nextPlayerId;
  openModal('modalAddTeam');
}

function previewTeamLogoImage(input) {
  const preview = document.getElementById('newTeamLogoPreview');
  if (input.files && input.files[0]) {
    const reader = new FileReader();
    reader.onload = (e) => {
      preview.src = e.target.result;
      preview.classList.remove('hidden');
    };
    reader.readAsDataURL(input.files[0]);
  }
}

function togglePlayingOwnerFields() {
  const isChecked = document.getElementById('isPlayingOwner').checked;
  const container = document.getElementById('playingOwnerFields');
  if (isChecked) container.classList.remove('hidden');
  else container.classList.add('hidden');
}

async function submitNewTeam(e) {
  e.preventDefault();
  const btn = document.getElementById('btnSaveTeam');
  btn.disabled = true;
  btn.innerText = '⏳ Saving Team...';
  setSyncStatus('syncing', 'Saving...');

	const logoInput = document.getElementById('newTeamLogoFile');
	  let logoBase64 = '';
	  let logoName = '';
	  if (logoInput && logoInput.files && logoInput.files[0]) {
		logoName = logoInput.files[0].name;
		logoBase64 = await compressPhoto(logoInput.files[0]);
	  }

	  const teamPayload = {
		teamID: document.getElementById('newTeamID').value.trim(),
		teamName: document.getElementById('newTeamName').value.trim(),
		ownerName: document.getElementById('newTeamOwner').value.trim(),
		logoURL: document.getElementById('newTeamLogo').value.trim() || '🏏',
		logoBase64: logoBase64,
		logoName: logoName,
		logoType: 'image/jpeg',
		totalPurse: Number(document.getElementById('newTeamPurse').value || 100000)
	  };
  
  const isPlayingOwner = document.getElementById('isPlayingOwner').checked;

  try {
    const teamRes = await apiRequest('', 'POST', { action: 'addTeam', payload: teamPayload });
    if (!teamRes.success) throw new Error(teamRes.error || 'Team creation failed');

    logUserActivity(`🏏 New Team Added: ${teamPayload.teamName} (Owner: ${teamPayload.ownerName}, Purse: ₹${teamPayload.totalPurse.toLocaleString()})`, 'team');

    if (isPlayingOwner) {
      btn.innerText = '⏳ Assigning Playing Owner...';
      const ownerPhotoInput = document.getElementById('ownerPhotoFile');
      let imageBase64 = '';
      let imageName = '';

      if (ownerPhotoInput.files && ownerPhotoInput.files[0]) {
        imageName = ownerPhotoInput.files[0].name;
        imageBase64 = await compressPhoto(ownerPhotoInput.files[0]);
      }

      const ownerPlayerId = document.getElementById('ownerPlayerID').value.trim() || (state.players.length + 1).toString();
      const ownerPrice = Number(document.getElementById('ownerPrice').value || 0);
      const ownerBucket = document.getElementById('ownerBucketSelect').value || 'All Rounders';

      const playerPayload = {
        playerID: ownerPlayerId,
        playerName: teamPayload.ownerName,
        mobile: document.getElementById('ownerMobile').value.trim() || '9999999999',
        age: document.getElementById('ownerAge').value || '',
        area: document.getElementById('ownerArea').value.trim() || 'Owner',
        basePrice: ownerPrice,
        role: ownerBucket,
        category: 'Playing Owner',
        battingStyle: 'Right Hand',
        bowlingStyle: 'None',
        imageBase64: imageBase64,
        imageName: imageName,
        imageType: 'image/jpeg'
      };

      await apiRequest('', 'POST', { action: 'addPlayer', payload: playerPayload });

      await apiRequest('', 'POST', {
        action: 'recordAuctionResult',
        payload: {
          playerID: ownerPlayerId,
          playerName: teamPayload.ownerName,
          status: 'SOLD',
          teamID: teamPayload.teamID,
          teamName: teamPayload.teamName,
          soldPrice: ownerPrice
        }
      });

      logUserActivity(`👑 Playing Owner ${teamPayload.ownerName} [${ownerBucket}] assigned directly to ${teamPayload.teamName} (₹${ownerPrice.toLocaleString()})`, 'sold');
    }

    closeModal('modalAddTeam');
    await fetchInitialData();
    showToast(`Team "${teamPayload.teamName}" saved successfully!`, 'info');
  } catch (err) {
    showToast('Failed to save team: ' + err.message, 'error');
    setSyncStatus('error', 'Failed');
  } finally {
    btn.disabled = false;
    btn.innerText = 'Save Team';
  }
}

function previewEditTeamLogoImage(input) {
  const preview = document.getElementById('editTeamLogoPreview');
  if (input.files && input.files[0]) {
    const reader = new FileReader();
    reader.onload = (e) => {
      preview.src = e.target.result;
      preview.classList.remove('hidden');
    };
    reader.readAsDataURL(input.files[0]);
  }
}

function openEditTeamModal(teamId) {
  const t = state.teams.find(x => x.TeamID.toString() === teamId.toString());
  if (!t) return;

  document.getElementById('formEditTeam').reset();
  document.getElementById('editOriginalTeamID').value = t.TeamID;
  document.getElementById('editTeamID').value = t.TeamID;
  document.getElementById('editTeamName').value = t.TeamName;
  document.getElementById('editTeamOwner').value = t.OwnerName;
  document.getElementById('editTeamPurse').value = t.TotalPurse;
  document.getElementById('editTeamLogo').value = t.LogoURL || '';

  const preview = document.getElementById('editTeamLogoPreview');
  if (t.LogoURL && (t.LogoURL.startsWith('http') || t.LogoURL.startsWith('data:'))) {
    preview.src = t.LogoURL;
    preview.classList.remove('hidden');
  } else {
    preview.classList.add('hidden');
  }

  openModal('modalEditTeam');
}

async function submitEditTeam(e) {
  e.preventDefault();
  const btn = document.getElementById('btnUpdateTeam');
  btn.disabled = true;
  btn.innerText = '⏳ Updating Team...';
  setSyncStatus('syncing', 'Updating...');

  const logoInput = document.getElementById('editTeamLogoFile');
  let logoBase64 = '';
  let logoName = '';
  if (logoInput && logoInput.files && logoInput.files[0]) {
    logoName = logoInput.files[0].name;
    logoBase64 = await compressPhoto(logoInput.files[0]);
  }

  const payload = {
    originalTeamID: document.getElementById('editOriginalTeamID').value.trim(),
    teamID: document.getElementById('editTeamID').value.trim(),
    teamName: document.getElementById('editTeamName').value.trim(),
    ownerName: document.getElementById('editTeamOwner').value.trim(),
    totalPurse: Number(document.getElementById('editTeamPurse').value || 100000),
    logoURL: document.getElementById('editTeamLogo').value.trim() || '🏏',
    logoBase64: logoBase64,
    logoName: logoName,
    logoType: 'image/jpeg'
  };

  try {
    const res = await apiRequest('', 'POST', { action: 'editTeam', payload: payload });
    if (!res.success) throw new Error(res.error || 'Team update failed');

    const msg = `✏️ Team Updated: ${payload.teamName}`;
    logUserActivity(msg, 'team');
    showToast(msg, 'info');

    closeModal('modalEditTeam');
    await fetchInitialData();
  } catch (err) {
    showToast('Failed to update team: ' + err.message, 'error');
    setSyncStatus('error', 'Failed');
  } finally {
    btn.disabled = false;
    btn.innerText = 'Update Team';
  }
}

// 18. TOP MENU NAVIGATION & THEME CONTROLS
function navigateTab(tabId) {
  document.querySelectorAll('.tab-pane').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.top-nav-item').forEach(btn => btn.classList.remove('active'));
  document.querySelectorAll('.mob-nav-btn').forEach(btn => btn.classList.remove('active'));

  const activePane = document.getElementById(`tab-${tabId}`);
  if (activePane) activePane.classList.add('active');

  const matchingBtn = document.querySelector(`.top-nav-item[data-tab="${tabId}"]`);
  if (matchingBtn) {
    matchingBtn.classList.add('active');
    matchingBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }

  // Sync mobile bottom nav active indicator
  const mobBtn = document.querySelector(`.mob-nav-btn[data-tab="${tabId}"]`);
  if (mobBtn) {
    mobBtn.classList.add('active');
  } else {
    // Highlight "More" tab if viewing Upcoming, Unsold, Updates, or Reports
    document.getElementById('mobMoreBtn')?.classList.add('active');
  }

  if (tabId === 'exports') renderReportsSummary();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toggleMobileMoreSheet(open) {
  const sheet = document.getElementById('mobileMoreOverlay');
  if (!sheet) return;
  const shouldOpen = typeof open === 'boolean' ? open : sheet.classList.contains('hidden');
  if (shouldOpen) {
    sheet.classList.remove('hidden');
    sheet.style.display = 'flex';
  } else {
    sheet.classList.add('hidden');
    sheet.style.display = '';
  }
}
window.toggleMobileMoreSheet = toggleMobileMoreSheet;

function toggleTheme() {
  const html = document.documentElement;
  const current = html.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  const btn = document.getElementById('themeToggleBtn');
  if (btn) btn.innerText = next === 'dark' ? '🌙' : '☀️';
}

function openModal(id) { document.getElementById(id)?.classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id)?.classList.add('hidden'); }

function populateTeamDropdowns() {
  const sel = document.getElementById('stageTeamSelect');
  if (!sel) return;
  sel.innerHTML = '<option value="">-- Choose Purchasing Team --</option>';
  state.teams.forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.TeamID;
    opt.innerText = `${t.TeamName} (${t.OwnerName})`;
    sel.appendChild(opt);
  });
}

function setSyncStatus(type, msg) {
  const dot = document.getElementById('syncDot');
  const lbl = document.getElementById('syncLabel');
  if (dot) dot.className = `status-dot ${type}`;
  if (lbl && msg) lbl.innerText = msg;
}

// 19. BUCKET-WISE 3-PER-ROW PLAYER CATALOG PDF (WITH MOBILE & AGE)
async function getImageBase64ForPDF(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: 'cors' });
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  } catch (e) {
    return null;
  }
}

async function exportPlayerCatalogPDF() {
  const btn = document.getElementById('btnExportCatalogPDF');
  const bucketSel = document.getElementById('exportCatalogBucketSelect');
  const chosenBucket = bucketSel ? bucketSel.value : 'ALL';

  const targetPlayers = chosenBucket === 'ALL'
    ? state.players
    : state.players.filter(p => p.Role.toLowerCase() === chosenBucket.toLowerCase());

  if (targetPlayers.length === 0) {
    showToast(`No players found in bucket "${chosenBucket}".`, 'error');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerText = '⏳ Generating 3-Row Bucket PDF...';
  }
  showToast(`Generating 3-row PDF catalog for ${chosenBucket}...`, 'info');

  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Header Banner
    doc.setFillColor(10, 17, 40);
    doc.rect(0, 0, pageWidth, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13.5);
    doc.setFont('helvetica', 'bold');
    doc.text(`GBCL 2026 - ${chosenBucket.toUpperCase()} BUCKET CATALOG`, pageWidth / 2, 11, { align: 'center' });
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(56, 189, 248);
    doc.text(`MMN Golden Boys Champions League | Total Players: ${targetPlayers.length}`, pageWidth / 2, 18, { align: 'center' });

    const marginX = 10;
    const gapX = 5;
    const gapY = 6;
    const cols = 3;
    const cardW = (pageWidth - marginX * 2 - gapX * (cols - 1)) / cols; // ~60mm
    const cardH = 58; // Increased height to fit Mobile & Age cleanly

    let startY = 30;
    let colIdx = 0;

    for (let i = 0; i < targetPlayers.length; i++) {
      const p = targetPlayers[i];

      if (startY + cardH > pageHeight - 10) {
        doc.addPage();
        startY = 14;
      }

      const x = marginX + colIdx * (cardW + gapX);
      const y = startY;

      // Outer Card Box
      doc.setDrawColor(30, 58, 121);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(x, y, cardW, cardH, 3, 3, 'FD');

      // Top Navy Header Bar inside Card
      doc.setFillColor(16, 31, 66);
      doc.roundedRect(x, y, cardW, 8, 2, 2, 'F');
      doc.setTextColor(56, 189, 248);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.text(`#${p.PlayerID}`, x + 3, y + 5.5);

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(6.5);
      doc.text((p.Role || 'Player').toUpperCase().substring(0, 18), x + cardW - 3, y + 5.5, { align: 'right' });

      // Photo Box
      const photoW = 19;
      const photoH = 24;
      const photoX = x + 3;
      const photoY = y + 11;

      doc.setDrawColor(203, 213, 225);
      doc.rect(photoX, photoY, photoW, photoH);

      const imgData = await getImageBase64ForPDF(p.PhotoURL);
      if (imgData) {
        try {
          doc.addImage(imgData, 'JPEG', photoX, photoY, photoW, photoH);
        } catch (imgErr) {
          doc.setFontSize(6);
          doc.setTextColor(100, 116, 139);
          doc.text('PHOTO', photoX + photoW / 2, photoY + photoH / 2, { align: 'center' });
        }
      } else {
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        doc.text('NO PHOTO', photoX + photoW / 2, photoY + photoH / 2, { align: 'center' });
      }

      // Details Column (Name, Mobile, Age, Bat/Bowl, Area)
      const textX = photoX + photoW + 3;
      const maxTextW = cardW - photoW - 8;

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      const nameLines = doc.splitTextToSize(p.PlayerName || 'Unknown', maxTextW);
      doc.text(nameLines.slice(0, 1), textX, y + 14.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(51, 65, 85);
      doc.text(`Mob: ${p.Mobile || '-'}`, textX, y + 19.5);
      doc.text(`Age: ${p.Age ? p.Age + ' Yrs' : '-'}`, textX, y + 24);
      doc.text(`Bat: ${p.BattingStyle || '-'}`, textX, y + 28.5);
      doc.text(`Bowl: ${p.BowlingStyle || '-'}`, textX, y + 33);
      doc.text(`Area: ${(p.Area || '-').substring(0, 14)}`, textX, y + 37.5);

      // Bottom Base Price Bar
      doc.setFillColor(226, 232, 240);
      doc.rect(x + 1, y + cardH - 10, cardW - 2, 9, 'F');
      doc.setTextColor(5, 150, 105);
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.text(`Base: Rs. ${p.BasePrice.toLocaleString()}`, x + cardW / 2, y + cardH - 4, { align: 'center' });

      colIdx++;
      if (colIdx >= cols) {
        colIdx = 0;
        startY += cardH + gapY;
      }
    }

    const safeFileName = chosenBucket.replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`GBCL_${safeFileName}_Catalog.pdf`);
    showToast(`Downloaded ${chosenBucket} 3-Row PDF Catalog!`, 'info');
  } catch (err) {
    console.error(err);
    showToast('Error generating catalog PDF: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = 'Download Selected Bucket PDF';
    }
  }
}

async function exportTeamsPDF() {
  if (state.teams.length === 0) {
    showToast('No teams available to export.', 'error');
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(10, 17, 40);
  doc.rect(0, 0, pageWidth, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('GBCL 2026 - FRANCHISE SQUADS & PURSE REPORT', pageWidth / 2, 13, { align: 'center' });

  let currentY = 28;

  for (const t of state.teams) {
    const squad = state.players.filter(p => p.SoldTeamID.toString() === t.TeamID.toString());
    const used = squad.reduce((sum, p) => sum + Number(p.SoldPrice || 0), 0);
    const balance = t.TotalPurse - used;

    if (currentY > 245) {
      doc.addPage();
      currentY = 18;
    }

    doc.setFillColor(16, 31, 66);
    doc.rect(14, currentY, pageWidth - 28, 13, 'F');

    let textStartX = 18;
    if (t.LogoURL && t.LogoURL.startsWith('http')) {
      const logoB64 = await getImageBase64ForPDF(t.LogoURL);
      if (logoB64) {
        try {
          doc.addImage(logoB64, 'JPEG', 16, currentY + 1.5, 10, 10);
          textStartX = 29;
        } catch (e) {}
      }
    }

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.text(`${t.TeamName.toUpperCase()}  (Owner: ${t.OwnerName})`, textStartX, currentY + 8.5);

    doc.setFontSize(8.5);
    doc.setTextColor(56, 189, 248);
    doc.text(`Purse: Rs.${t.TotalPurse.toLocaleString()} | Used: Rs.${used.toLocaleString()} | Bal: Rs.${balance.toLocaleString()}`, pageWidth - 18, currentY + 8.5, { align: 'right' });

    const tableRows = squad.length > 0
      ? squad.map((p, idx) => [
          idx + 1,
          `#${p.PlayerID}`,
          p.PlayerName,
          p.Role,
          p.Mobile || '-',
          `Rs. ${Number(p.SoldPrice).toLocaleString()}`
        ])
      : [['-', '-', 'No players acquired yet', '-', '-', '-']];

    doc.autoTable({
      startY: currentY + 14,
      margin: { left: 14, right: 14 },
      head: [['#', 'ID', 'Player Name', 'Bucket', 'Mobile', 'Price']],
      body: tableRows,
      theme: 'grid',
      headStyles: { fillColor: [30, 58, 121], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      columnStyles: { 5: { halign: 'right', fontStyle: 'bold' } }
    });

    currentY = doc.lastAutoTable.finalY + 10;
  }

  doc.save('GBCL_All_Teams_Squads.pdf');
  showToast('Teams & Squads PDF downloaded!', 'info');
}

function exportToExcel() {
    const rows = state.players.map(p => {
        const team = state.teams.find(t => t.TeamID.toString() === p.SoldTeamID.toString());
        const soldPrice = Number(p.SoldPrice || 0);
        const refund5Pct = p.Status === 'SOLD' ? Math.round(soldPrice * 0.05) : 0;

        return {
            'Player ID': p.PlayerID,
            'Name': p.PlayerName,
            'Bucket (Role)': p.Role,
            'Category': p.Category,
            'Mobile': p.Mobile,
            'Age': p.Age,
            'Area': p.Area,
            'Base Price': p.BasePrice,
            'Status': p.Status,
            'Team': team ? team.TeamName : 'None',
            'Sold Price': soldPrice,
            '5% Refund (₹)': refund5Pct
        };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Roster');
    XLSX.writeFile(wb, 'GBCL_Auction_Summary.xlsx');
    showToast('Master Excel file downloaded with 5% Refund!', 'info');
}

function exportToPDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  doc.setFontSize(14);
  doc.text('GBCL 2026 - Auction Day Master Roster', 14, 15);
  doc.autoTable({
    startY: 22,
    head: [['ID', 'Player Name', 'Bucket', 'Mobile', 'Age', 'Status', 'Team', 'Sold Price']],
    body: state.players.map(p => {
      const team = state.teams.find(t => t.TeamID.toString() === p.SoldTeamID.toString());
      return [p.PlayerID, p.PlayerName, p.Role, p.Mobile || '-', p.Age || '-', p.Status, team ? team.TeamName : '-', `Rs. ${p.SoldPrice}`];
    }),
    headStyles: { fillColor: [16, 31, 66] },
    styles: { fontSize: 7.5 }
  });
  doc.save('GBCL_Auction_Summary_Table.pdf');
  showToast('Summary Table PDF downloaded!', 'info');
}

// 20. INITIALIZATION
document.addEventListener('DOMContentLoaded', () => {
  fetchInitialData();
});

// Safe wrapper at the bottom of app.js — leaves all existing functions untouched
function navigateArenaPlayer(step) {
    if (!state.activeBucket) return;
    const list = state.players.filter(
        p => p.Role.toLowerCase() === state.activeBucket.toLowerCase() && p.Status === state.arenaQueueStatus
    );
    if (list.length === 0) return;

    let currentIdx = state.activePlayer
        ? list.findIndex(p => p.PlayerID.toString() === state.activePlayer.PlayerID.toString())
        : -1;
    if (currentIdx === -1) currentIdx = 0;

    const targetIdx = (currentIdx + step + list.length) % list.length;
    loadPlayerToStage(list[targetIdx].PlayerID);
}

// Automatically syncs the "1 / 4" counter whenever renderArenaBucketQueue runs
const _origRenderArenaBucketQueue = renderArenaBucketQueue;
renderArenaBucketQueue = function () {
    _origRenderArenaBucketQueue();
    const list = state.players.filter(
        p => p.Role.toLowerCase() === state.activeBucket.toLowerCase() && p.Status === state.arenaQueueStatus
    );
    const posEl = document.getElementById('arenaQueuePosition');
    const prevBtn = document.getElementById('btnPrevArenaPlayer');
    const nextBtn = document.getElementById('btnNextArenaPlayer');

    if (list.length === 0) {
        if (posEl) posEl.innerText = '0 / 0';
        if (prevBtn) prevBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
    } else {
        const idx = state.activePlayer
            ? list.findIndex(p => p.PlayerID.toString() === state.activePlayer.PlayerID.toString())
            : -1;
        if (posEl) posEl.innerText = `${idx >= 0 ? idx + 1 : 1} / ${list.length}`;
        if (prevBtn) prevBtn.disabled = list.length <= 1;
        if (nextBtn) nextBtn.disabled = list.length <= 1;
    }
};

// 21. JERSEY PRINTING ORDER EXPORTS (TEAM-WISE + SIZE SUMMARY)
function buildJerseySummaryRows() {
    const sizeCounts = {};
    const detailRows = state.players.map(p => {
        const team = state.teams.find(t => t.TeamID.toString() === p.SoldTeamID.toString());
        const size = (p.TShirtSize || 'UNSPECIFIED').toUpperCase();
        sizeCounts[size] = (sizeCounts[size] || 0) + 1;
        return {
            teamName: team ? team.TeamName : 'Unassigned / Pool',
            playerID: p.PlayerID,
            playerName: p.PlayerName,
            tShirtName: p.TShirtName || p.PlayerName || '-',
            tShirtNumber: p.TShirtNumber || '-',
            tShirtSize: size,
            mobile: p.Mobile || '-'
        };
    });

    // Sort grouped by Team Name, then Player ID
    detailRows.sort((a, b) => a.teamName.localeCompare(b.teamName) || Number(a.playerID) - Number(b.playerID));
    return { detailRows, sizeCounts };
}

function exportJerseyOrderExcel() {
    if (state.players.length === 0) {
        showToast('No players available to export.', 'error');
        return;
    }
    const { detailRows, sizeCounts } = buildJerseySummaryRows();

    const sheet1Data = detailRows.map((r, i) => ({
        'Sr': i + 1,
        'Team': r.teamName,
        'ID': r.playerID,
        'Player Name': r.playerName,
        'Print Name (Back)': r.tShirtName,
        'Jersey No.': r.tShirtNumber,
        'Size': r.tShirtSize,
        'Mobile': r.mobile
    }));

    const sheet2Data = Object.keys(sizeCounts).sort().map(size => ({
        'T-Shirt Size': size,
        'Total Quantity': sizeCounts[size]
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet1Data), 'Team-Wise Jerseys');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet2Data), 'Size Summary');
    XLSX.writeFile(wb, 'GBCL_2027_Jersey_Order.xlsx');
    showToast('Jersey Printing Excel downloaded!', 'info');
}

function exportJerseyOrderPDF() {
    if (state.players.length === 0) {
        showToast('No players available to export.', 'error');
        return;
    }
    const { detailRows, sizeCounts } = buildJerseySummaryRows();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFillColor(10, 17, 40);
    doc.rect(0, 0, pageWidth, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13.5);
    doc.setFont('helvetica', 'bold');
    doc.text('GBCL 2027 - JERSEY PRINTING ORDER LIST', pageWidth / 2, 13, { align: 'center' });

    const sizeSummaryText = Object.keys(sizeCounts)
        .sort()
        .map(s => `${s}: ${sizeCounts[s]}`)
        .join('   |   ');

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text(`Total Jerseys: ${detailRows.length}`, 14, 27);
    doc.setFont('helvetica', 'normal');
    doc.text(`Size Breakdown: ${sizeSummaryText}`, 14, 33);

    doc.autoTable({
        startY: 38,
        margin: { left: 14, right: 14 },
        head: [['#', 'Team', 'ID', 'Player Name', 'Name on Back', 'No.', 'Size']],
        body: detailRows.map((r, i) => [
            i + 1,
            r.teamName,
            `#${r.playerID}`,
            r.playerName,
            r.tShirtName,
            r.tShirtNumber,
            r.tShirtSize
        ]),
        headStyles: { fillColor: [16, 31, 66], fontSize: 8 },
        bodyStyles: { fontSize: 8 }
    });

    doc.save('GBCL_2027_Jersey_Order.pdf');
    showToast('Jersey Printing PDF downloaded!', 'info');
}

// 22. UNDO LAST AUCTION ACTION (REVERT ACCIDENTAL SOLD / UNSOLD)
async function undoLastAuctionAction() {
    if (!lastAuctionAction) {
        showToast('No recent action to undo.', 'info');
        return;
    }

    const snap = lastAuctionAction;
    const p = state.players.find(x => x.PlayerID.toString() === snap.playerID.toString());
    if (!p) return;

    if (!confirm(`Revert #${snap.playerID} ${snap.playerName} back to ${snap.prevStatus}?`)) return;

    // Restore local player state immediately
    p.Status = snap.prevStatus;
    p.SoldTeamID = snap.prevTeamID;
    p.SoldPrice = snap.prevSoldPrice;

    const undoBtn = document.getElementById('btnUndoAuction');
    if (undoBtn) undoBtn.classList.add('hidden');
    lastAuctionAction = null;

    const msg = `↩ Undid last action: #${p.PlayerID} ${p.PlayerName} restored to ${p.Status}`;
    logUserActivity(msg, 'info');
    showToast(msg, 'info');

    // Re-open player's bucket & queue right on that player
    state.activeBucket = p.Role;
    state.arenaQueueStatus = snap.prevQueueStatus || 'PENDING';
    populateBucketDropdowns();
    renderArenaBucketBoxes();
    const bucketPlayers = state.players.filter(x => x.Role.toLowerCase() === state.activeBucket.toLowerCase());
    updateBucketStatsBadges(bucketPlayers);
    renderPurseBar();
    renderTeamsLedgers();
    renderPlayerCardsGrid('upcoming');
    renderPlayerCardsGrid('sold');
    renderPlayerCardsGrid('unsold');
    renderReportsSummary();
    loadPlayerToStage(p.PlayerID);

    // Sync reversion back to Google Sheet
    setSyncStatus('syncing', 'Undoing...');
    try {
        await apiRequest('', 'POST', {
            action: 'recordAuctionResult',
            payload: {
                playerID: p.PlayerID,
                playerName: p.PlayerName,
                status: p.Status,
                teamID: p.SoldTeamID,
                teamName: '',
                soldPrice: p.SoldPrice
            }
        });
        setSyncStatus('online', 'Saved');
    } catch (err) {
        console.error(err);
        setSyncStatus('error', 'Sync Failed');
        showToast('Reverted locally, but sheet sync failed. Click refresh later.', 'error');
    }
}