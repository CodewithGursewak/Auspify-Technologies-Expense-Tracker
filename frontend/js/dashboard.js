document.addEventListener('DOMContentLoaded', async () => {
  const user = await window.FinTrack.requireAuth();
  if (!user) return;

  const { apiFetch, formatCurrency, formatDate, todayIso, showToast, escapeHtml, drawGroupedBarChart, drawDoughnutChart } =
    window.FinTrack;

  let summaryData = null;

  function populateQuickCategories(type) {
    const select = document.getElementById('quickCategory');
    const cats = type === 'income' ? window.FinTrack.INCOME_CATEGORIES : window.FinTrack.EXPENSE_CATEGORIES;
    select.innerHTML = cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  }

  async function loadDashboard() {
    try {
      summaryData = await apiFetch('/api/summary');
      document.getElementById('kpiBalance').textContent = formatCurrency(summaryData.netBalance);
      document.getElementById('kpiIncome').textContent = formatCurrency(summaryData.monthIncome);
      document.getElementById('kpiExpense').textContent = formatCurrency(summaryData.monthExpenses);
      document.getElementById('kpiSavings').textContent = `${summaryData.savingsRate}%`;
      document.getElementById('kpiTotalCount').textContent = `${summaryData.totalCount} total records`;

      const pct = Math.min(summaryData.budgetUsedPct, 100);
      const fill = document.getElementById('budgetBarFill');
      fill.style.width = `${pct}%`;
      fill.classList.toggle('over', summaryData.budgetUsedPct > 100);

      document.getElementById('budgetLabel').textContent = `${formatCurrency(summaryData.monthExpenses)} spent of ${formatCurrency(
        summaryData.monthlyBudget
      )} monthly budget (${summaryData.budgetUsedPct}%)`;

      const recentEl = document.getElementById('recentList');
      if (!summaryData.recentTransactions.length) {
        recentEl.innerHTML = '<div class="empty-state">No transactions yet. Add your first income or expense!</div>';
      } else {
        recentEl.innerHTML = summaryData.recentTransactions
          .map((tx) => {
            const sign = tx.type === 'income' ? '+' : '-';
            return `
              <div class="recent-item">
                <div class="recent-info">
                  <div class="recent-title">${escapeHtml(tx.title)}</div>
                  <div class="recent-sub">${escapeHtml(tx.category)} · ${formatDate(tx.date)}</div>
                </div>
                <div class="recent-amount tabular ${tx.type}">${sign}${formatCurrency(tx.amount)}</div>
              </div>
            `;
          })
          .join('');
      }

      renderCharts();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function renderCharts() {
    if (!summaryData) return;
    const trendCanvas = document.getElementById('trendChart');
    const catCanvas = document.getElementById('categoryChart');
    const labels = summaryData.monthlyTrend.map((m) => m.month);
    const inc = summaryData.monthlyTrend.map((m) => m.income);
    const exp = summaryData.monthlyTrend.map((m) => m.expense);
    drawGroupedBarChart(trendCanvas, labels, inc, exp);

    const catItems = summaryData.categoryBreakdown.map((c) => ({ label: c.category, value: c.total }));
    drawDoughnutChart(catCanvas, catItems);
  }

  // Quick Add Modal
  const modal = document.getElementById('quickModal');
  const openBtn = document.getElementById('openQuickAdd');
  const closeBtn = document.getElementById('closeQuickModal');
  const cancelBtn = document.getElementById('cancelQuickModal');
  const typeSelect = document.getElementById('quickType');
  const form = document.getElementById('quickForm');

  openBtn.addEventListener('click', () => {
    form.reset();
    document.getElementById('quickDate').value = todayIso();
    populateQuickCategories('expense');
    modal.classList.add('open');
  });

  const closeModal = () => modal.classList.remove('open');
  closeBtn.addEventListener('click', closeModal);
  cancelBtn.addEventListener('click', closeModal);
  typeSelect.addEventListener('change', (e) => populateQuickCategories(e.target.value));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      type: document.getElementById('quickType').value,
      title: document.getElementById('quickTitle').value.trim(),
      amount: Number(document.getElementById('quickAmount').value),
      category: document.getElementById('quickCategory').value,
      payment_method: document.getElementById('quickMethod').value,
      date: document.getElementById('quickDate').value,
      notes: document.getElementById('quickNotes').value.trim(),
    };
    try {
      await apiFetch('/api/transactions', { method: 'POST', body: JSON.stringify(payload) });
      closeModal();
      showToast('Transaction added successfully.');
      await loadDashboard();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  window.addEventListener('resize', renderCharts);
  await loadDashboard();
});
