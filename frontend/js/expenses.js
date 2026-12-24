document.addEventListener('DOMContentLoaded', async () => {
  const user = await window.FinTrack.requireAuth();
  if (!user) return;

  const { apiFetch, formatCurrency, formatDate, todayIso, showToast, escapeHtml, EXPENSE_CATEGORIES } = window.FinTrack;

  const tbody = document.getElementById('expenseTableBody');
  const form = document.getElementById('expenseForm');
  const catSelect = document.getElementById('expenseCategory');
  const filterCat = document.getElementById('filterExpenseCat');

  let editingId = null;
  let rows = [];

  catSelect.innerHTML = EXPENSE_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  filterCat.innerHTML =
    '<option value="all">All Categories</option>' +
    EXPENSE_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  document.getElementById('expenseDate').value = todayIso();

  async function loadExpenses() {
    const params = new URLSearchParams({ type: 'expense', sort: 'date_desc' });
    if (filterCat.value !== 'all') params.set('category', filterCat.value);
    const search = document.getElementById('searchExpense').value.trim();
    if (search) params.set('search', search);

    try {
      const data = await apiFetch(`/api/transactions?${params.toString()}`);
      rows = data.transactions || [];
      renderExpenses();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function renderExpenses() {
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const maxTx = rows.reduce((m, r) => (r.amount > m ? r.amount : m), 0);
    document.getElementById('totalExpenseStat').textContent = formatCurrency(total);
    document.getElementById('countExpenseStat').textContent = String(rows.length);
    document.getElementById('maxExpenseStat').textContent = formatCurrency(maxTx);

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No expenses recorded yet.</td></tr>';
      return;
    }

    tbody.innerHTML = rows
      .map(
        (tx) => `
      <tr>
        <td>${formatDate(tx.date)}</td>
        <td>
          <div class="tx-title-cell">
            <strong>${escapeHtml(tx.title)}</strong>
            ${tx.notes ? `<span class="tx-note">${escapeHtml(tx.notes)}</span>` : ''}
          </div>
        </td>
        <td><span class="badge badge-expense">${escapeHtml(tx.category)}</span></td>
        <td>${escapeHtml(tx.payment_method)}</td>
        <td class="tabular recent-amount expense">-${formatCurrency(tx.amount)}</td>
        <td>
          <div class="table-actions">
            <button class="icon-btn" data-edit="${tx.id}">Edit</button>
            <button class="icon-btn delete" data-del="${tx.id}">Delete</button>
          </div>
        </td>
      </tr>`
      )
      .join('');
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      type: 'expense',
      title: document.getElementById('expenseTitle').value.trim(),
      amount: Number(document.getElementById('expenseAmount').value),
      category: catSelect.value,
      payment_method: document.getElementById('expenseMethod').value,
      date: document.getElementById('expenseDate').value,
      notes: document.getElementById('expenseNotes').value.trim(),
    };

    try {
      if (editingId) {
        await apiFetch(`/api/transactions/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Expense updated.');
        editingId = null;
        document.getElementById('expenseSubmitBtn').textContent = 'Add Expense';
      } else {
        await apiFetch('/api/transactions', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Expense recorded.');
      }
      form.reset();
      document.getElementById('expenseDate').value = todayIso();
      await loadExpenses();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  tbody.addEventListener('click', async (e) => {
    const editId = e.target.getAttribute('data-edit');
    const delId = e.target.getAttribute('data-del');
    if (editId) {
      const tx = rows.find((r) => String(r.id) === String(editId));
      if (!tx) return;
      editingId = tx.id;
      document.getElementById('expenseTitle').value = tx.title;
      document.getElementById('expenseAmount').value = tx.amount;
      catSelect.value = tx.category;
      document.getElementById('expenseMethod').value = tx.payment_method;
      document.getElementById('expenseDate').value = tx.date;
      document.getElementById('expenseNotes').value = tx.notes || '';
      document.getElementById('expenseSubmitBtn').textContent = 'Update Expense';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (delId) {
      if (!confirm('Delete this expense?')) return;
      try {
        await apiFetch(`/api/transactions/${delId}`, { method: 'DELETE' });
        showToast('Expense deleted.');
        await loadExpenses();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  filterCat.addEventListener('change', loadExpenses);
  document.getElementById('searchExpense').addEventListener('input', loadExpenses);
  await loadExpenses();
});
