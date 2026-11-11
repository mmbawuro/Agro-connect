const buyerGreeting = document.querySelector('#buyer-greeting');
const inquiryList = document.querySelector('#buyer-inquiry-list');
const inquiryNotice = document.querySelector('#inquiry-notice');

function showInquiryNotice(message, success = false) {
  inquiryNotice.textContent = message;
  inquiryNotice.classList.add('is-visible');
  inquiryNotice.classList.toggle('is-success', success);
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Accept: 'application/json', ...(options.headers || {}) }
  });
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

function statusBadge(status) {
  const badge = document.createElement('span');
  badge.className = `inquiry-status${status === 'responded' ? ' is-responded' : status === 'closed' ? ' is-closed' : ''}`;
  badge.textContent = status === 'responded' ? 'Seller responded' : status === 'closed' ? 'Closed' : 'Awaiting reply';
  return badge;
}

function renderInquiry(inquiry) {
  const card = document.createElement('article');
  card.className = 'inquiry-card';
  card.id = `buyer-inquiry-${inquiry.id}`;
  card.tabIndex = -1;
  const main = document.createElement('div');
  main.className = 'inquiry-card-main';
  const heading = document.createElement('div');
  heading.className = 'inquiry-card-heading';
  const title = document.createElement('h3');

  if (inquiry.productId) {
    const link = document.createElement('a');
    link.href = `/product.html?id=${encodeURIComponent(inquiry.productId)}`;
    link.textContent = inquiry.productName;
    title.append(link);
  } else {
    title.textContent = inquiry.productName;
  }

  heading.append(title, statusBadge(inquiry.status));
  const subtitle = document.createElement('p');
  subtitle.className = 'inquiry-card-subtitle';
  subtitle.textContent = `Seller: ${inquiry.sellerName}${inquiry.state ? ` · ${[inquiry.localGovernmentArea, inquiry.state].filter(Boolean).join(', ')}` : ''}`;
  const message = document.createElement('p');
  message.className = 'inquiry-card-message';
  message.textContent = inquiry.message;
  main.append(heading, subtitle, message);

  if (inquiry.requestedQuantity) {
    const quantity = document.createElement('p');
    quantity.className = 'inquiry-card-quantity';
    quantity.textContent = `Requested quantity: ${inquiry.requestedQuantity}`;
    main.append(quantity);
  }
  if (inquiry.sellerResponse) {
    const response = document.createElement('section');
    response.className = 'inquiry-response';
    const responseTitle = document.createElement('h4');
    responseTitle.textContent = 'Seller response';
    const responseBody = document.createElement('p');
    responseBody.textContent = inquiry.sellerResponse;
    response.append(responseTitle, responseBody);
    main.append(response);
  }

  const actions = document.createElement('div');
  actions.className = 'inquiry-actions';
  if (inquiry.productId) {
    const view = document.createElement('a');
    view.className = 'btn btn-outline-brand';
    view.href = `/product.html?id=${encodeURIComponent(inquiry.productId)}`;
    view.textContent = 'View listing';
    actions.append(view);
  }
  card.append(main, actions);
  return card;
}

async function loadBuyerProfile() {
  const data = await requestJson('/api/auth/me');
  buyerGreeting.textContent = `Welcome, ${data.user.fullName}`;
}

async function loadBuyerInquiries() {
  inquiryList.setAttribute('aria-busy', 'true');
  try {
    const data = await requestJson('/api/buyer/inquiries');
    const inquiries = data.inquiries;
    document.querySelector('#inquiry-count').textContent = String(inquiries.length);
    document.querySelector('#response-count').textContent = String(inquiries.filter((item) => Boolean(item.sellerResponse)).length);
    if (inquiries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'inquiry-empty';
      empty.textContent = 'You have not sent any purchase inquiries yet. Browse current listings to find grains and legumes from registered sellers.';
      inquiryList.replaceChildren(empty);
    } else {
      inquiryList.replaceChildren(...inquiries.map(renderInquiry));
    }
  } catch (error) {
    showInquiryNotice(error.message || 'Unable to load your purchase inquiries.');
    const empty = document.createElement('p');
    empty.className = 'inquiry-empty';
    empty.textContent = 'Your inquiries could not be loaded. Please try again.';
    inquiryList.replaceChildren(empty);
  } finally {
    inquiryList.setAttribute('aria-busy', 'false');
  }
}

async function getCsrfToken() {
  const data = await requestJson('/api/auth/csrf-token');
  if (typeof data.csrfToken !== 'string') {
    throw new Error('Unable to initialize the secure form. Refresh and try again.');
  }
  return data.csrfToken;
}

async function logout(event) {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    await requestJson('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrfToken }
    });
    window.location.assign('/index.html');
  } catch (error) {
    showInquiryNotice(error.message || 'Unable to log out. Please try again.');
    button.disabled = false;
  }
}

document.querySelector('#refresh-inquiries').addEventListener('click', loadBuyerInquiries);
document.querySelector('#logout-form').addEventListener('submit', logout);

Promise.all([loadBuyerProfile(), loadBuyerInquiries()]).catch((error) => {
  showInquiryNotice(error.message || 'Unable to load your buyer dashboard.');
});
