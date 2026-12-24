(function () {
  const TOKEN_KEY = 'fintrack_token';
  const USER_KEY = 'fintrack_user';

  const EXPENSE_CATEGORIES = [
    'Housing',
    'Food & Dining',
    'Transport',
    'Utilities',
    'Entertainment',
    'Healthcare',
    'Shopping',
    'Education',
    'Travel',
    'Other Expense',
  ];

  const INCOME_CATEGORIES = [
    'Salary',
    'Freelance',
    'Investments',
    'Business',
    'Rental',
    'Other Income',
  ];

  const PAYMENT_METHODS = ['Card', 'Bank Transfer', 'Cash', 'UPI / Wallet'];

  const CHART_COLORS = [
    '#0f766e',
    '#2563eb',
    '#d97706',
    '#e11d48',
    '#7c3aed',
    '#059669',
    '#db2777',
    '#0284c7',
    '#65a30d',
    '#64748b',
  ];

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function getCachedUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async function apiFetch(url, options = {}) {
    const token = getToken();
    const headers = {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));

    if (res.status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/register')) {
      clearSession();
      window.location.href = '/login.html';
      throw new Error(data.error || 'Session expired');
    }

    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function formatCurrency(amount, currencyOverride) {
    const user = getCachedUser();
    const currency = currencyOverride || (user && user.currency) || 'USD';
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(Number(amount) || 0);
    } catch {
      return `${currency} ${(Number(amount) || 0).toFixed(2)}`;
    }
  }

  function formatDate(isoDate) {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function todayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function showToast(message, isError = false) {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast${isError ? ' error' : ''}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3200);
  }

  function initShell(user) {
    const nameEl = document.getElementById('topbarUserName');
    const avatarEl = document.getElementById('topbarUserAvatar');
    if (nameEl) nameEl.textContent = user.name;
    if (avatarEl) avatarEl.textContent = (user.name || 'U').charAt(0).toUpperCase();

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        clearSession();
        window.location.href = '/login.html';
      });
    }

    const menuToggle = document.getElementById('menuToggle');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    if (menuToggle && sidebar && overlay) {
      const close = () => {
        sidebar.classList.remove('open');
        overlay.classList.remove('open');
      };
      menuToggle.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        overlay.classList.toggle('open');
      });
      overlay.addEventListener('click', close);
    }
  }

  async function requireAuth() {
    const token = getToken();
    if (!token) {
      window.location.href = '/login.html';
      return null;
    }
    try {
      const { user } = await apiFetch('/api/auth/me');
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      initShell(user);
      return user;
    } catch {
      clearSession();
      window.location.href = '/login.html';
      return null;
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Lightweight Canvas Grouped Bar Chart (Income vs Expense)
  function drawGroupedBarChart(canvas, labels, incomeData, expenseData) {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(rect.width || 400, 280);
    const height = Math.max(rect.height || 260, 220);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const pad = { top: 28, right: 16, bottom: 38, left: 56 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxVal = Math.max(100, ...incomeData, ...expenseData) * 1.15;
    const steps = 4;

    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= steps; i++) {
      const val = (maxVal / steps) * i;
      const y = pad.top + plotH - (plotH * i) / steps;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      const label = val >= 1000 ? `${(val / 1000).toFixed(1)}k` : Math.round(val).toString();
      ctx.fillText(label, pad.left - 8, y);
    }

    // Legend
    ctx.textAlign = 'left';
    ctx.fillStyle = '#059669';
    ctx.fillRect(pad.left, 8, 10, 10);
    ctx.fillStyle = '#334155';
    ctx.fillText('Income', pad.left + 15, 13);

    ctx.fillStyle = '#e11d48';
    ctx.fillRect(pad.left + 74, 8, 10, 10);
    ctx.fillStyle = '#334155';
    ctx.fillText('Expense', pad.left + 89, 13);

    const n = labels.length || 1;
    const groupW = plotW / n;
    const barW = Math.min(20, Math.max(8, groupW * 0.28));

    labels.forEach((lbl, idx) => {
      const cx = pad.left + groupW * idx + groupW / 2;
      const incH = (incomeData[idx] / maxVal) * plotH;
      const expH = (expenseData[idx] / maxVal) * plotH;

      // Income bar
      ctx.fillStyle = '#059669';
      ctx.beginPath();
      ctx.roundRect(cx - barW - 2, pad.top + plotH - incH, barW, incH, [4, 4, 0, 0]);
      ctx.fill();

      // Expense bar
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.roundRect(cx + 2, pad.top + plotH - expH, barW, expH, [4, 4, 0, 0]);
      ctx.fill();

      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, cx, height - 16);
    });
  }

  // Lightweight Canvas Doughnut Chart
  function drawDoughnutChart(canvas, items) {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(rect.width || 320, 240);
    const height = Math.max(rect.height || 260, 220);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const total = items.reduce((s, it) => s + Number(it.value || 0), 0);
    if (!items.length || total <= 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No data for this period', width / 2, height / 2);
      return;
    }

    const radius = Math.min(width * 0.28, height * 0.38, 86);
    const cx = Math.min(width * 0.3, radius + 24);
    const cy = height / 2;

    let startAngle = -Math.PI / 2;
    items.forEach((it, idx) => {
      const slice = (Number(it.value) / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, startAngle + slice);
      ctx.arc(cx, cy, radius * 0.56, startAngle + slice, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = CHART_COLORS[idx % CHART_COLORS.length];
      ctx.fill();
      startAngle += slice;
    });

    // Center total
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatCurrency(total), cx, cy);

    // Legend on right
    const legendX = cx + radius + 24;
    let legendY = Math.max(24, cy - (Math.min(items.length, 7) * 24) / 2);
    ctx.textAlign = 'left';
    ctx.font = '12px Inter, system-ui, sans-serif';

    items.slice(0, 7).forEach((it, idx) => {
      const pct = ((Number(it.value) / total) * 100).toFixed(0);
      ctx.fillStyle = CHART_COLORS[idx % CHART_COLORS.length];
      ctx.fillRect(legendX, legendY - 5, 10, 10);

      ctx.fillStyle = '#334155';
      const label = `${it.label} (${pct}%)`;
      ctx.fillText(label, legendX + 16, legendY);
      legendY += 24;
    });
  }

  window.FinTrack = {
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    PAYMENT_METHODS,
    getToken,
    setSession,
    clearSession,
    getCachedUser,
    apiFetch,
    formatCurrency,
    formatDate,
    todayIso,
    showToast,
    requireAuth,
    escapeHtml,
    drawGroupedBarChart,
    drawDoughnutChart,
  };
})();
