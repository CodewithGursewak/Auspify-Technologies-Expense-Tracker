document.addEventListener('DOMContentLoaded', async () => {
  const user = await window.FinTrack.requireAuth();
  if (!user) return;

  const { apiFetch, formatCurrency, formatDate, todayIso, showToast, escapeHtml, getToken } = window.FinTrack;

  const tbody = document.getElementById('txTableBody');
  const modal = document.getElementById('txModal');
  const form = document.getElementById('txForm');
  const typeSelect = document.getElementById('txType');
  const catSelect = document.getElementById('txCategory');

  let editingId = null;
  let currentRows = [];

  function populateFormCategories(type, selected) {
    const list = type === 'income' ? window.FinTrack.INCOME_CATEGORIES : window.FinTrack.EXPENSE_CATEGORIES;
    catSelect.innerHTML = list.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if (selected && list.includes(selected)) catSelect.value = selected;
  }

  function populateFilterCategories() {
    const filterCat = document.getElementById('filterCategory');
    const all = [...new Set([...window.FinTrack.EXPENSE_CATEGORIES, ...window.FinTrack.INCOME_CATEGORIES])];
    filterCat.innerHTML =
      '<option value="all">All Categories</option>' +
      all.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  }

  async function loadTransactions() {
    const params = new URLSearchParams();
    const type = document.getElementById('filterType').value;
    const category = document.getElementById('filterCategory').value;
    const search = document.getElementById('filterSearch').value.trim();
    const startDate = document.getElementById('filterStart').value;
    const endDate = document.getElementById('filterEnd').value;
    const sort = document.getElementById('filterSort').value;

    if (type !== 'all') params.set('type', type);
    if (category !== 'all') params.set('category', category);
    if (search) params.set('search', search);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (sort) params.set('sort', sort);

    try {
      const data = await apiFetch(`/api/transactions?${params.toString()}`);
      currentRows = data.transactions || [];
      renderTable();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function renderTable() {
    let inc = 0;
    let exp = 0;
    currentRows.forEach((r) => {
      if (r.type === 'income') inc += r.amount;
      else exp += r.amount;
    });

    document.getElementById('stripIncome').textContent = formatCurrency(inc);
    document.getElementById('stripExpense').textContent = formatCurrency(exp);
    document.getElementById('stripNet').textContent = formatCurrency(inc - exp);

    if (!currentRows.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No matching transactions found.</td></tr>';
      return;
    }

    tbody.innerHTML = currentRows
      .map((tx) => {
        const sign = tx.type === 'income' ? '+' : '-';
        return `
          <tr>
            <td>${formatDate(tx.date)}</td>
            <td>
              <div class="tx-title-cell">
                <strong>${escapeHtml(tx.title)}</strong>
                ${tx.notes ? `<span class="tx-note">${escapeHtml(tx.notes)}</span>` : ''}
              </div>
            </td>
            <td><span class="badge badge-neutral">${escapeHtml(tx.category)}</span></td>
            <td>${escapeHtml(tx.payment_method)}</td>
            <td><span class="badge badge-${tx.type}">${tx.type === 'income' ? 'Income' : 'Expense'}</span></td>
            <td class="tabular recent-amount ${tx.type}">${sign}${formatCurrency(tx.amount)}</td>
            <td>
              <div class="table-actions">
                <button class="icon-btn" data-edit="${tx.id}">Edit</button>
                <button class="icon-btn delete" data-del="${tx.id}">Delete</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function openModal(tx = null) {
    editingId = tx ? tx.id : null;
    document.getElementById('txModalTitle').textContent = tx ? 'Edit Transaction' : 'Add Transaction';
    form.reset();
    const type = tx ? tx.type : 'expense';
    typeSelect.value = type;
    populateFormCategories(type, tx ? tx.category : null);
    document.getElementById('txTitle').value = tx ? tx.title : '';
    document.getElementById('txAmount').value = tx ? tx.amount : '';
    document.getElementById('txMethod').value = tx ? tx.payment_method : 'Card';
    document.getElementById('txDate').value = tx ? tx.date : todayIso();
    document.getElementById('txNotes').value = tx ? tx.notes || '' : '';
    modal.classList.add('open');
  }

  const closeModal = () => modal.classList.remove('open');
  document.getElementById('openTxModal').addEventListener('click', () => openModal(null));
  document.getElementById('closeTxModal').addEventListener('click', closeModal);
  document.getElementById('cancelTxModal').addEventListener('click', closeModal);
  typeSelect.addEventListener('change', (e) => populateFormCategories(e.target.value));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      type: typeSelect.value,
      title: document.getElementById('txTitle').value.trim(),
      amount: Number(document.getElementById('txAmount').value),
      category: catSelect.value,
      payment_method: document.getElementById('txMethod').value,
      date: document.getElementById('txDate').value,
      notes: document.getElementById('txNotes').value.trim(),
    };

    try {
      if (editingId) {
        await apiFetch(`/api/transactions/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Transaction updated.');
      } else {
        await apiFetch('/api/transactions', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Transaction added.');
      }
      closeModal();
      await loadTransactions();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  tbody.addEventListener('click', async (e) => {
    const editId = e.target.getAttribute('data-edit');
    const delId = e.target.getAttribute('data-del');
    if (editId) {
      const tx = currentRows.find((r) => String(r.id) === String(editId));
      if (tx) openModal(tx);
    }
    if (delId) {
      if (!confirm('Delete this transaction?')) return;
      try {
        await apiFetch(`/api/transactions/${delId}`, { method: 'DELETE' });
        showToast('Transaction deleted.');
        await loadTransactions();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  document.getElementById('exportCsvBtn').addEventListener('click', async () => {
    try {
      const res = await fetch('/api/export', {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'expense-tracker-export.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  ['filterType', 'filterCategory', 'filterStart', 'filterEnd', 'filterSort'].forEach((id) => {
    document.getElementById(id).addEventListener('change', loadTransactions);
  });
  document.getElementById('filterSearch').addEventListener('input', loadTransactions);

  populateFilterCategories();
  await loadTransactions();
});
