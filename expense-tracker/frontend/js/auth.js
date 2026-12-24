document.addEventListener('DOMContentLoaded', () => {
  if (window.FinTrack.getToken()) {
    window.location.href = '/index.html';
    return;
  }

  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const errorBox = document.getElementById('authError');

  function showError(msg) {
    if (!errorBox) return;
    errorBox.textContent = msg;
    errorBox.classList.add('visible');
  }

  function clearError() {
    if (!errorBox) return;
    errorBox.textContent = '';
    errorBox.classList.remove('visible');
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearError();
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;

      try {
        const data = await window.FinTrack.apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        window.FinTrack.setSession(data.token, data.user);
        window.location.href = '/index.html';
      } catch (err) {
        showError(err.message);
      }
    });
  }

  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearError();
      const name = document.getElementById('name').value.trim();
      const email = document.getElementById('email').value.trim();
      const currency = document.getElementById('currency').value;
      const password = document.getElementById('password').value;
      const confirmPassword = document.getElementById('confirmPassword').value;

      if (password !== confirmPassword) {
        showError('Passwords do not match.');
        return;
      }

      try {
        const data = await window.FinTrack.apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, currency, password }),
        });
        window.FinTrack.setSession(data.token, data.user);
        window.location.href = '/index.html';
      } catch (err) {
        showError(err.message);
      }
    });
  }
});
