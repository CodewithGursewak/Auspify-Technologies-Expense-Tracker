document.addEventListener('DOMContentLoaded', async () => {
  const user = await window.FinTrack.requireAuth();
  if (!user) return;

  const { apiFetch, formatCurrency, formatDate, todayIso, showToast, escapeHtml, INCOME_CATEGORIES } = window.FinTrack;

  const tbody = document.getElementById('incomeTableBody');
  const form = document.getElementById('incomeForm');
  const catSelect = document.getElementById('incomeCategory');
  const filterCat = document.getElementById('filterIncomeCat');

  let editingId = null;
  let rows = [];

  catSelect.innerHTML = INCOME_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  filterCat.innerHTML =
    '<option value="all">All Sources</option>' +
    INCOME_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  document.getElementById('incomeDate').value = todayIso();

  async function loadIncome() {
    const params = new URLSearchParams({ type: 'income', sort: 'date_desc' });
    if (filterCat.value !== 'all') params.set('category', filterCat.value);
    const search = document.getElementById('searchIncome').value.trim();
    if (search) params.set('search', search);

    try {
      const data = await apiFetch(`/api/transactions?${params.toString()}`);
      rows = data.transactions || [];
      renderIncome();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function renderIncome() {
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const avg = rows.length ? total / rows.length : 0;
    document.getElementById('totalIncomeStat').textContent = formatCurrency(total);
    document.getElementById('countIncomeStat').textContent = String(rows.length);
    document.getElementById('avgIncomeStat').textContent = formatCurrency(avg);

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No income records yet.</td></tr>';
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
        <td><span class="badge badge-income">${escapeHtml(tx.category)}</span></td>
        <td>${escapeHtml(tx.payment_method)}</td>
        <td class="tabular recent-amount income">+${formatCurrency(tx.amount)}</td>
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
      type: 'income',
      title: document.getElementById('incomeTitle').value.trim(),
      amount: Number(document.getElementById('incomeAmount').value),
      category: catSelect.value,
      payment_method: document.getElementById('incomeMethod').value,
      date: document.getElementById('incomeDate').value,
      notes: document.getElementById('incomeNotes').value.trim(),
    };

    try {
      if (editingId) {
        await apiFetch(`/api/transactions/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Income updated.');
        editingId = null;
        document.getElementById('incomeSubmitBtn').textContent = 'Add Income';
      } else {
        await apiFetch('/api/transactions', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Income recorded.');
      }
      form.reset();
      document.getElementById('incomeDate').value = todayIso();
      await loadIncome();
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
      document.getElementById('incomeTitle').value = tx.title;
      document.getElementById('incomeAmount').value = tx.amount;
      catSelect.value = tx.category;
      document.getElementById('incomeMethod').value = tx.payment_method;
      document.getElementById('incomeDate').value = tx.date;
      document.getElementById('incomeNotes').value = tx.notes || '';
      document.getElementById('incomeSubmitBtn').textContent = 'Update Income';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (delId) {
      if (!confirm('Delete this income entry?')) return;
      try {
        await apiFetch(`/api/transactions/${delId}`, { method: 'DELETE' });
        showToast('Income deleted.');
        await loadIncome();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  filterCat.addEventListener('change', loadIncome);
  document.getElementById('searchIncome').addEventListener('input', loadIncome);
  await loadIncome();
});
