const authForm = document.querySelector('#auth-form');
const authMessage = document.querySelector('#auth-message');
const submitButton = authForm.querySelector('button[type="submit"]');

async function getCsrfToken() {
  const response = await fetch('/api/auth/csrf-token', {
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error(`Unable to initialize the secure form (HTTP ${response.status}).`);
  }

  const data = await response.json();
  if (typeof data.csrfToken !== 'string') {
    throw new Error('Unable to initialize the secure form.');
  }
  return data.csrfToken;
}

function showMessage(message, isSuccess = false) {
  authMessage.textContent = message;
  authMessage.classList.add('is-visible');
  authMessage.classList.toggle('is-success', isSuccess);
}

function getIntendedDestination() {
  const destination = new URLSearchParams(window.location.search).get('returnTo');
  return ['/buyer/dashboard', '/seller/dashboard', '/admin/dashboard'].includes(destination)
    ? destination
    : null;
}

function getPostAuthDestination(user) {
  const destination = getIntendedDestination();
  if (user.role === 'admin') {
    return '/admin/dashboard';
  }
  return destination && destination !== '/admin/dashboard' ? destination : '/index.html';
}

async function submitAuthForm(event) {
  event.preventDefault();
  authMessage.classList.remove('is-visible', 'is-success');
  submitButton.disabled = true;
  const originalButtonText = submitButton.textContent;
  submitButton.textContent = authForm.dataset.authForm === 'register' ? 'Creating account...' : 'Logging in...';

  try {
    const csrfToken = await getCsrfToken();
    const payload = Object.fromEntries(new FormData(authForm).entries());
    const response = await fetch(`/api/auth/${authForm.dataset.authForm}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken
      },
      body: JSON.stringify(payload)
    });
    const data = await response.json();

    if (!response.ok) {
      const validationMessages = Array.isArray(data.details)
        ? data.details.map((detail) => detail.message).join(' ')
        : '';
      throw new Error(validationMessages || data.error || 'Unable to complete your request.');
    }

    const nextPage = getPostAuthDestination(data.user);
    if (authForm.dataset.authForm === 'login') {
      try {
        window.sessionStorage.setItem('agro-connect:show-login-notifications', '1');
      } catch (storageError) {
        console.error('Unable to prepare login notifications:', storageError);
      }
    }
    showMessage(authForm.dataset.authForm === 'register'
      ? 'Your account is ready. Taking you to your workspace...'
      : 'You are logged in. Taking you to your selected workspace...', true);
    window.setTimeout(() => window.location.assign(nextPage), 500);
  } catch (error) {
    const message = error instanceof TypeError
      ? 'Cannot reach the server. Start Agro-Connect Market with npm start, then try again.'
      : error.message || 'Unable to complete your request. Please try again.';
    showMessage(message);
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = originalButtonText;
  }
}

if (authForm.dataset.authForm === 'register') {
  const returnTo = getIntendedDestination();
  const loginLink = document.querySelector('.auth-switch a');
  if (returnTo && loginLink) {
    loginLink.href = `./login.html?returnTo=${encodeURIComponent(returnTo)}`;
  }
} else {
  const returnTo = getIntendedDestination();
  const registerLink = document.querySelector('.auth-switch a');
  if (returnTo && registerLink) {
    registerLink.href = `./register.html?returnTo=${encodeURIComponent(returnTo)}`;
  }
}

authForm.addEventListener('submit', submitAuthForm);
