const productState = document.querySelector('#product-detail-state');
const detail = document.querySelector('#product-detail');
let currentUser = null;
let currentProduct = null;
const currencyFormatter = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 2
});

function addDetail(tag, className, text) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  element.textContent = text;
  return element;
}

function renderProduct(product, user) {
  currentProduct = product;
  document.title = `${product.name} | Agro-Connect Market`;
  const imageWrap = document.createElement('div');
  imageWrap.className = 'product-detail-image-wrap';
  if (product.imageUrl) {
    const image = document.createElement('img');
    image.className = 'product-detail-image';
    image.src = product.imageUrl;
    image.alt = product.imageAlt || product.name;
    image.addEventListener('error', () => {
      image.replaceWith(addDetail('span', 'product-detail-no-image', 'Product image unavailable'));
    }, { once: true });
    imageWrap.append(image);
  } else {
    imageWrap.append(addDetail('span', 'product-detail-no-image', 'No product image provided'));
  }

  const info = document.createElement('div');
  info.className = 'product-detail-info';
  info.append(addDetail('span', 'product-category', product.category));
  info.append(addDetail('h1', '', product.name));

  const numericPrice = Number(product.pricePerUnit);
  const price = document.createElement('p');
  price.className = 'product-detail-price';
  price.textContent = Number.isFinite(numericPrice) ? currencyFormatter.format(numericPrice) : 'Price on request';
  price.append(addDetail('span', '', ` / ${product.quantityUnit}`));
  info.append(price);

  const locationText = [product.localGovernmentArea, product.state].filter(Boolean).join(', ');
  info.append(addDetail('p', 'product-detail-location', locationText ? `Located in ${locationText}` : 'Location provided by seller'));
  info.append(addDetail('p', 'product-detail-quantity', `${product.quantity} ${product.quantityUnit} currently available`));

  const description = document.createElement('section');
  description.className = 'product-detail-description';
  description.append(addDetail('h2', '', 'About this product'));
  description.append(addDetail('p', '', product.description));
  info.append(description);

  const seller = document.createElement('section');
  seller.className = 'seller-detail';
  seller.append(addDetail('h2', '', 'Seller'));
  seller.append(addDetail('p', '', `Listed by ${product.sellerName}`));
  if (product.state) {
    seller.append(addDetail('p', '', product.state));
  }
  info.append(seller);

  const contact = document.createElement('div');
  contact.className = 'seller-contact-cta';
  if (!user) {
    const link = document.createElement('a');
    link.className = 'btn btn-brand';
    link.href = `/login?returnTo=${encodeURIComponent('/buyer/dashboard')}`;
    link.textContent = 'Log in to contact seller';
    contact.append(link);
    contact.append(addDetail('p', '', 'Buyer inquiries are handled through your account.'));
  } else if (user.role !== 'admin') {
    const form = document.createElement('form');
    form.className = 'product-inquiry-form';
    form.id = 'product-inquiry-form';
    form.noValidate = true;
    form.append(addDetail('h2', '', 'Contact seller'));
    const messageLabel = document.createElement('label');
    messageLabel.htmlFor = 'inquiry-message';
    messageLabel.textContent = 'Message';
    const message = document.createElement('textarea');
    message.id = 'inquiry-message';
    message.name = 'message';
    message.minLength = 10;
    message.maxLength = 2000;
    message.required = true;
    message.rows = 4;
    message.placeholder = 'Tell the seller what you need and ask any questions.';
    const quantityLabel = document.createElement('label');
    quantityLabel.htmlFor = 'inquiry-quantity';
    quantityLabel.textContent = `Requested quantity (${product.quantityUnit}) · optional`;
    const quantity = document.createElement('input');
    quantity.id = 'inquiry-quantity';
    quantity.name = 'requestedQuantity';
    quantity.type = 'number';
    quantity.min = '0.01';
    quantity.max = '9999999999.99';
    quantity.step = '0.01';
    quantity.inputMode = 'decimal';
    const notice = addDetail('p', 'inquiry-form-notice', '');
    notice.id = 'inquiry-form-notice';
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    const submit = document.createElement('button');
    submit.className = 'btn btn-brand';
    submit.type = 'submit';
    submit.textContent = 'Send inquiry';
    form.append(messageLabel, message, quantityLabel, quantity, notice, submit);
    form.addEventListener('submit', submitProductInquiry);
    contact.append(form);
  } else {
    contact.append(addDetail('p', 'product-inquiry-note', 'Administrator accounts cannot send purchase inquiries.'));
  }
  info.append(contact);

  detail.replaceChildren(imageWrap, info);
  detail.hidden = false;
  productState.hidden = true;
}

async function submitProductInquiry(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = form.elements.message;
  const requestedQuantity = form.elements.requestedQuantity;
  const notice = form.querySelector('#inquiry-form-notice');
  const button = form.querySelector('button[type="submit"]');
  notice.classList.remove('is-success');

  if (message.value.trim().length < 10 || message.value.length > 2000) {
    notice.textContent = 'Message must be between 10 and 2,000 characters.';
    return;
  }
  if (requestedQuantity.value && (!Number.isFinite(Number(requestedQuantity.value)) || Number(requestedQuantity.value) <= 0)) {
    notice.textContent = 'Requested quantity must be greater than zero.';
    return;
  }

  button.disabled = true;
  notice.textContent = 'Sending your inquiry...';
  try {
    const tokenResponse = await fetch('/api/auth/csrf-token', { headers: { Accept: 'application/json' } });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || typeof tokenData.csrfToken !== 'string') {
      throw new Error(tokenData.error || 'Unable to initialize the secure form. Refresh and try again.');
    }

    const payload = {
      message: message.value.trim(),
      ...(requestedQuantity.value ? { requestedQuantity: requestedQuantity.value } : {})
    };
    const response = await fetch(`/api/products/${encodeURIComponent(currentProduct.id)}/inquiries`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-CSRF-Token': tokenData.csrfToken
      },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Unable to send inquiry (status ${response.status}).`);
    }

    form.reset();
    notice.textContent = 'Your inquiry has been sent to the seller. Track their response from your buyer dashboard.';
    notice.classList.add('is-success');
  } catch (error) {
    console.error('Unable to send product inquiry:', error);
    notice.textContent = error.message || 'Unable to send your inquiry. Please try again.';
  } finally {
    button.disabled = false;
  }
}

async function loadProduct() {
  const productId = new URLSearchParams(window.location.search).get('id')
    || window.location.pathname.split('/').filter(Boolean).at(-1);
  if (!productId || !/^[1-9]\d{0,19}$/.test(productId)) {
    productState.textContent = 'Product listing was not found.';
    return;
  }

  try {
    const response = await fetch(`/api/products/${encodeURIComponent(productId)}`, {
      headers: { Accept: 'application/json' }
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }
    if (!data.product) {
      throw new Error('Product listing was not found.');
    }
    renderProduct(data.product, currentUser);
  } catch (error) {
    console.error('Unable to load product details:', error);
    productState.textContent = error.message || 'Product details are temporarily unavailable.';
  }
}

async function loadAccountActions() {
  const accountActions = document.querySelector('#account-actions');
  try {
    const response = await fetch('/api/auth/me', { headers: { Accept: 'application/json' } });
    if (response.status === 401) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`Account request failed with status ${response.status}`);
    }
    const { user } = await response.json();
    if (!user || !user.fullName || !user.role) {
      throw new Error('Account response did not contain a valid user');
    }
    currentUser = user;
    const greeting = addDetail('span', 'nav-welcome', `Hi, ${user.fullName}`);
    const destinations = user.role === 'admin'
      ? [['/admin/dashboard', 'Admin dashboard']]
      : [['/buyer/dashboard', 'Buy Grains'], ['/seller/dashboard', 'Sell Grains']];
    const dashboardLinks = destinations.map(([href, label]) => {
      const link = document.createElement('a');
      link.className = 'btn btn-login';
      link.href = href;
      link.textContent = label;
      return link;
    });
    const logout = document.createElement('button');
    logout.className = 'btn btn-brand btn-sm';
    logout.type = 'button';
    logout.textContent = 'Log out';
    logout.addEventListener('click', async () => {
      logout.disabled = true;
      try {
        const tokenResponse = await fetch('/api/auth/csrf-token', { headers: { Accept: 'application/json' } });
        if (!tokenResponse.ok) {
          throw new Error(`CSRF token request failed with status ${tokenResponse.status}`);
        }
        const { csrfToken } = await tokenResponse.json();
        const logoutResponse = await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'X-CSRF-Token': csrfToken }
        });
        if (!logoutResponse.ok) {
          throw new Error(`Logout request failed with status ${logoutResponse.status}`);
        }
        window.location.reload();
      } catch (error) {
        console.error('Unable to log out:', error);
        window.alert('Unable to log out. Please try again.');
        logout.disabled = false;
      }
    });
    accountActions.replaceChildren(greeting, ...dashboardLinks, logout);
    return user;
  } catch (error) {
    console.error('Unable to load account actions:', error);
    return null;
  }
}

document.querySelector('#current-year').textContent = String(new Date().getFullYear());
loadAccountActions().then(() => loadProduct());
