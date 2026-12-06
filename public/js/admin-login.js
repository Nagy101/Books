async function checkSession() {
  try {
    const state = await api('/api/admin/session');
    if (state.authenticated) location.href = '/admin/index.html';
  } catch {
    // Not authenticated
  }
}

document.querySelector('#loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector('#loginMessage');
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  message.textContent = '';

  try {
    await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    location.href = '/admin/index.html';
  } catch (error) {
    message.textContent = error.message;
    button.disabled = false;
  }
});

checkSession();
