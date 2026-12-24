document.addEventListener('DOMContentLoaded', async () => {
  const user = await window.FinTrack.requireAuth();
  if (!user) return;

  const { apiFetch, showToast, formatCurrency, EXPENSE_CATEGORIES, escapeHtml } = window.FinTrack;

  document.getElementById('profName').value = user.name;
  document.getElementById('profEmail').value = user.email;
  document.getElementById('profCurrency').value = user.currency || 'USD';
  document.getElementById('profBudget').value = user.monthly_budget ?? 3000;

  const budgetCatSelect = document.getElementById('budgetCat');
  budgetCatSelect.innerHTML = EXPENSE_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');

  async function loadBudgets() {
    try {
      const data = await apiFetch('/api/budgets');
      const listEl = document.getElementById('savedBudgetsList');
      if (!data.budgets.length) {
        listEl.innerHTML = '<div class="empty-state">No category budgets set yet.</div>';
        return;
      }
      listEl.innerHTML = data.budgets
        .map(
          (b) => `
        <div class="recent-item">
          <span class="recent-title">${escapeHtml(b.category)}</span>
          <strong class="tabular">${formatCurrency(b.limit_amount)} / mo</strong>
        </div>`
        )
        .join('');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: document.getElementById('profName').value.trim(),
          currency: document.getElementById('profCurrency').value,
          monthly_budget: Number(document.getElementById('profBudget').value),
        }),
      });
      localStorage.setItem('fintrack_user', JSON.stringify(data.user));
      document.getElementById('topbarUserName').textContent = data.user.name;
      document.getElementById('topbarUserAvatar').textContent = data.user.name.charAt(0).toUpperCase();
      showToast('Profile settings saved.');
      await loadBudgets();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById('currPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    try {
      await apiFetch('/api/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      document.getElementById('passwordForm').reset();
      showToast('Password updated successfully.');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('budgetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/budgets', {
        method: 'PUT',
        body: JSON.stringify({
          category: budgetCatSelect.value,
          limit_amount: Number(document.getElementById('budgetLimit').value),
        }),
      });
      document.getElementById('budgetLimit').value = '';
      showToast('Category budget saved.');
      await loadBudgets();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  await loadBudgets();
});
