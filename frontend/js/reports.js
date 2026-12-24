document.addEventListener('DOMContentLoaded', async () => {
  const user = await window.FinTrack.requireAuth();
  if (!user) return;

  const { apiFetch, formatCurrency, formatDate, showToast, escapeHtml, drawGroupedBarChart, drawDoughnutChart } =
    window.FinTrack;

  let reportData = null;

  async function loadReports() {
    const months = document.getElementById('reportRange').value;
    try {
      reportData = await apiFetch(`/api/reports?months=${months}`);
      renderAll();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function renderAll() {
    if (!reportData) return;

    const totalInc = reportData.monthlySeries.reduce((s, m) => s + m.income, 0);
    const totalExp = reportData.monthlySeries.reduce((s, m) => s + m.expense, 0);
    const net = totalInc - totalExp;

    document.getElementById('repTotalIncome').textContent = formatCurrency(totalInc);
    document.getElementById('repTotalExpense').textContent = formatCurrency(totalExp);
    document.getElementById('repNetCashflow').textContent = formatCurrency(net);

    drawGroupedBarChart(
      document.getElementById('reportTrendChart'),
      reportData.monthlySeries.map((m) => m.month),
      reportData.monthlySeries.map((m) => m.income),
      reportData.monthlySeries.map((m) => m.expense)
    );

    drawDoughnutChart(
      document.getElementById('reportExpenseCatChart'),
      reportData.expenseByCategory.map((c) => ({ label: c.category, value: c.total }))
    );

    drawDoughnutChart(
      document.getElementById('reportMethodChart'),
      reportData.paymentMethods.map((m) => ({ label: m.method, value: m.total }))
    );

    const budgetEl = document.getElementById('budgetComparisonList');
    if (!reportData.budgetComparison.length) {
      budgetEl.innerHTML = '<div class="empty-state">No category budgets configured yet.</div>';
    } else {
      budgetEl.innerHTML = reportData.budgetComparison
        .map((b) => {
          const pct = b.limit > 0 ? Math.min((b.spent / b.limit) * 100, 100) : 0;
          const over = b.spent > b.limit;
          return `
            <div class="budget-row">
              <div class="budget-row-top">
                <span>${escapeHtml(b.category)}</span>
                <span class="tabular">${formatCurrency(b.spent)} / ${formatCurrency(b.limit)}</span>
              </div>
              <div class="budget-bar-track">
                <div class="budget-bar-fill${over ? ' over' : ''}" style="width: ${pct}%"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    const topBody = document.getElementById('topExpensesBody');
    if (!reportData.topExpenses.length) {
      topBody.innerHTML = '<tr><td colspan="4" class="empty-state">No expenses in this period.</td></tr>';
    } else {
      topBody.innerHTML = reportData.topExpenses
        .map(
          (tx) => `
        <tr>
          <td><strong>${escapeHtml(tx.title)}</strong></td>
          <td><span class="badge badge-expense">${escapeHtml(tx.category)}</span></td>
          <td>${formatDate(tx.date)}</td>
          <td class="tabular recent-amount expense">-${formatCurrency(tx.amount)}</td>
        </tr>`
        )
        .join('');
    }
  }

  document.getElementById('reportRange').addEventListener('change', loadReports);
  window.addEventListener('resize', renderAll);
  await loadReports();
});
