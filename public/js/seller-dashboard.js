const listingForm = document.querySelector('#listing-form');
const productList = document.querySelector('#seller-products');
const dashboardNotice = document.querySelector('#dashboard-notice');
const submitButton = document.querySelector('#submit-listing');
const cancelEditButton = document.querySelector('#cancel-edit');
const imageInput = document.querySelector('#image');
const imagePreview = document.querySelector('#image-preview');
const inquiryList = document.querySelector('#seller-inquiry-list');
const inquiryNotice = document.querySelector('#inquiry-notice');
const currencyFormatter = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 2
});

let products = [];
let currentImageUrl;
let editingProductId = null;

function showNotice(message, success = false) {
  dashboardNotice.textContent = message;
  dashboardNotice.classList.add('is-visible');
  dashboardNotice.classList.toggle('is-success', success);
}

function clearNotice() {
  dashboardNotice.textContent = '';
  dashboardNotice.classList.remove('is-visible', 'is-success');
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.headers || {})
    }
  });
  const data = response.status === 204 ? {} : await response.json();

  if (!response.ok) {
    const details = Array.isArray(data.details) ? data.details.map((item) => item.message).join(' ') : '';
    throw new Error(details || data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

async function getCsrfToken() {
  const data = await requestJson('/api/auth/csrf-token');
  if (typeof data.csrfToken !== 'string') {
    throw new Error('Unable to initialize the secure form. Refresh the page and try again.');
  }
  return data.csrfToken;
}

async function loadSellerProfile() {
  const data = await requestJson('/api/auth/me');
  document.querySelector('#seller-greeting').textContent = `Welcome, ${data.user.fullName}`;
}

async function loadCategories() {
  const data = await requestJson('/api/seller/categories');
  const select = listingForm.elements.categoryId;
  select.replaceChildren(new Option('Choose a category', ''));

  for (const groupName of ['grains', 'legumes']) {
    const group = document.createElement('optgroup');
    group.label = groupName === 'grains' ? 'Grains' : 'Legumes';
    for (const category of data.categories.filter((item) => item.group === groupName)) {
      group.append(new Option(category.name, String(category.id)));
    }
    if (group.children.length > 0) {
      select.append(group);
    }
  }
}

function createProductCard(product) {
  const card = document.createElement('article');
  card.className = 'seller-product-card';
  card.id = `seller-product-${product.id}`;
  card.tabIndex = -1;

  const image = document.createElement('div');
  image.className = 'seller-product-image';
  if (product.imageUrl) {
    const imageElement = document.createElement('img');
    imageElement.src = product.imageUrl;
    imageElement.alt = product.name;
    imageElement.loading = 'lazy';
    imageElement.addEventListener('error', () => {
      image.replaceChildren(document.createTextNode('Image unavailable'));
    }, { once: true });
    image.append(imageElement);
  } else {
    image.textContent = 'No image';
  }

  const details = document.createElement('div');
  details.className = 'seller-product-details';

  const titleRow = document.createElement('div');
  titleRow.className = 'seller-product-title-row';
  const titleAndCategory = document.createElement('div');
  const title = document.createElement('h3');
  title.textContent = product.name;
  const category = document.createElement('span');
  category.className = 'product-category-label';
  category.textContent = product.category;
  titleAndCategory.append(title, category);

  const status = document.createElement('span');
  status.className = `product-status${product.availability === 'unavailable'
    ? ' is-available'
    : product.status === 'approved'
      ? ' is-approved'
      : product.status === 'rejected'
        ? ' is-rejected'
        : ''}`;
  status.textContent = product.availability === 'unavailable'
    ? 'Unavailable'
    : product.status === 'approved'
      ? 'Approved'
      : product.status === 'rejected'
        ? 'Needs changes'
        : 'Awaiting review';
  titleRow.append(titleAndCategory, status);

  const meta = document.createElement('div');
  meta.className = 'seller-product-meta';
  const price = document.createElement('strong');
  const numericPrice = Number(product.pricePerUnit);
  price.textContent = `${Number.isFinite(numericPrice) ? currencyFormatter.format(numericPrice) : 'Price on request'} / ${product.quantityUnit}`;
  const quantity = document.createElement('span');
  quantity.textContent = `${product.quantity} ${product.quantityUnit} available`;
  meta.append(price, quantity);

  const location = document.createElement('p');
  location.className = 'seller-product-location';
  location.textContent = [product.localGovernmentArea, product.state].filter(Boolean).join(', ');

  const actions = document.createElement('div');
  actions.className = 'seller-product-actions';

  const edit = document.createElement('button');
  edit.type = 'button';
  edit.textContent = 'Edit listing';
  edit.addEventListener('click', () => beginEdit(product));

  const availability = document.createElement('button');
  availability.type = 'button';
  availability.textContent = product.availability === 'available' ? 'Mark unavailable' : 'Mark available';
  availability.addEventListener('click', () => toggleAvailability(product, availability));

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'action-delete';
  remove.textContent = 'Delete';
  remove.addEventListener('click', () => deleteProduct(product, remove));

  actions.append(edit, availability, remove);
  details.append(titleRow, meta, location, actions);
  card.append(image, details);
  return card;
}

function renderProducts() {
  document.querySelector('#listing-count').textContent = String(products.length);
  document.querySelector('#pending-count').textContent = String(products.filter((product) => product.status === 'pending').length);
  productList.setAttribute('aria-busy', 'false');

  if (products.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'dashboard-empty';
    empty.textContent = 'You have not uploaded any products yet. Use the form to add your first grains or legumes listing.';
    productList.replaceChildren(empty);
    return;
  }

  productList.replaceChildren(...products.map(createProductCard));
}

async function loadProducts() {
  productList.setAttribute('aria-busy', 'true');
  try {
    const data = await requestJson('/api/seller/products');
    products = data.products;
    renderProducts();
    return true;
  } catch (error) {
    showNotice(error.message || 'Unable to load your listings.');
    const failure = document.createElement('p');
    failure.className = 'dashboard-empty';
    failure.textContent = 'Your listings could not be loaded. Please try again.';
    productList.replaceChildren(failure);
    productList.setAttribute('aria-busy', 'false');
    return false;
  }
}

function resetForm() {
  listingForm.reset();
  editingProductId = null;
  document.querySelector('#form-title').textContent = 'New product';
  submitButton.textContent = 'Publish for review';
  cancelEditButton.hidden = true;
  imageInput.required = false;
  imagePreview.replaceChildren();
  imagePreview.hidden = true;
  if (currentImageUrl) {
    URL.revokeObjectURL(currentImageUrl);
    currentImageUrl = undefined;
  }
}

function beginEdit(product) {
  clearNotice();
  editingProductId = product.id;
  for (const field of ['categoryId', 'name', 'description', 'quantity', 'quantityUnit', 'pricePerUnit', 'state', 'localGovernmentArea']) {
    listingForm.elements[field].value = product[field] ?? '';
  }
  imageInput.value = '';
  imageInput.required = false;
  document.querySelector('#form-title').textContent = 'Edit product';
  submitButton.textContent = 'Save and submit for review';
  cancelEditButton.hidden = false;
  imagePreview.replaceChildren();
  if (product.imageUrl) {
    const image = document.createElement('img');
    image.src = product.imageUrl;
    image.alt = `Current product image for ${product.name}`;
    imagePreview.append(image);
    imagePreview.hidden = false;
  } else {
    imagePreview.hidden = true;
  }
  document.querySelector('#listing-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function submitListing(event) {
  event.preventDefault();
  clearNotice();
  submitButton.disabled = true;
  const isEditing = Boolean(editingProductId);

  try {
    const csrfToken = await getCsrfToken();
    const formData = new FormData(listingForm);
    const file = imageInput.files[0];
    if (!file) {
      formData.delete('image');
    }

    const endpoint = editingProductId
      ? `/api/seller/products/${encodeURIComponent(editingProductId)}`
      : '/api/seller/products';
    const data = await requestJson(endpoint, {
      method: editingProductId ? 'PUT' : 'POST',
      headers: { 'X-CSRF-Token': csrfToken },
      body: formData
    });

    resetForm();
    const refreshed = await loadProducts();
    if (!refreshed) {
      showNotice('Product saved, but your listing list could not be refreshed. Please refresh the listings.', false);
      return;
    }
    showNotice(isEditing
      ? 'Product updated and submitted for review.'
      : 'Product added and submitted for review.', true);
    return data;
  } catch (error) {
    showNotice(error.message || 'Unable to save this listing. Please try again.');
  } finally {
    submitButton.disabled = false;
  }
}

async function toggleAvailability(product, button) {
  clearNotice();
  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    await requestJson(`/api/seller/products/${encodeURIComponent(product.id)}/availability`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({
        availability: product.availability === 'available' ? 'unavailable' : 'available'
      })
    });
    const refreshed = await loadProducts();
    if (!refreshed) {
      showNotice('Availability updated, but your listing list could not be refreshed. Please refresh the listings.', false);
      return;
    }
    showNotice('Product availability updated.', true);
  } catch (error) {
    showNotice(error.message || 'Unable to update availability.');
    button.disabled = false;
  }
}

async function deleteProduct(product, button) {
  if (!window.confirm(`Delete "${product.name}"? This cannot be undone.`)) {
    return;
  }

  clearNotice();
  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    await requestJson(`/api/seller/products/${encodeURIComponent(product.id)}`, {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': csrfToken }
    });
    const refreshed = await loadProducts();
    if (!refreshed) {
      showNotice('Product deleted, but your listing list could not be refreshed. Please refresh the listings.', false);
      return;
    }
    showNotice('Product listing deleted.', true);
  } catch (error) {
    showNotice(error.message || 'Unable to delete this listing.');
    button.disabled = false;
  }
}

function showInquiryNotice(message, success = false) {
  inquiryNotice.textContent = message;
  inquiryNotice.classList.add('is-visible');
  inquiryNotice.classList.toggle('is-success', success);
}

function createSellerInquiryCard(inquiry) {
  const card = document.createElement('article');
  card.className = 'inquiry-card';
  card.id = `seller-inquiry-${inquiry.id}`;
  card.tabIndex = -1;
  const main = document.createElement('div');
  main.className = 'inquiry-card-main';
  const heading = document.createElement('div');
  heading.className = 'inquiry-card-heading';
  const title = document.createElement('h3');
  title.textContent = inquiry.productName;
  const badge = document.createElement('span');
  badge.className = `inquiry-status${inquiry.status === 'responded' ? ' is-responded' : inquiry.status === 'closed' ? ' is-closed' : ''}`;
  badge.textContent = inquiry.status === 'responded' ? 'Responded' : inquiry.status === 'closed' ? 'Closed' : 'New inquiry';
  heading.append(title, badge);

  const subtitle = document.createElement('p');
  subtitle.className = 'inquiry-card-subtitle';
  subtitle.textContent = `From ${inquiry.buyerName}`;
  const message = document.createElement('p');
  message.className = 'inquiry-card-message';
  message.textContent = inquiry.message;
  main.append(heading, subtitle, message);

  if (inquiry.requestedQuantity) {
    const quantity = document.createElement('p');
    quantity.className = 'inquiry-card-quantity';
    quantity.textContent = `Requested quantity: ${inquiry.requestedQuantity}${inquiry.quantityUnit ? ` ${inquiry.quantityUnit}` : ''}`;
    main.append(quantity);
  }
  if (inquiry.sellerResponse) {
    const existingResponse = document.createElement('section');
    existingResponse.className = 'inquiry-response';
    const responseTitle = document.createElement('h4');
    responseTitle.textContent = 'Your response';
    const responseMessage = document.createElement('p');
    responseMessage.textContent = inquiry.sellerResponse;
    existingResponse.append(responseTitle, responseMessage);
    main.append(existingResponse);
  }

  const contact = document.createElement('div');
  contact.className = 'inquiry-contact';
  const email = document.createElement('a');
  email.href = `mailto:${encodeURIComponent(inquiry.buyerEmail)}`;
  email.textContent = inquiry.buyerEmail;
  contact.append(email);
  if (inquiry.buyerPhone) {
    const phone = document.createElement('a');
    phone.href = `tel:${encodeURIComponent(inquiry.buyerPhone)}`;
    phone.textContent = inquiry.buyerPhone;
    contact.append(phone);
  }
  main.append(contact);

  const actions = document.createElement('div');
  actions.className = 'inquiry-actions';
  if (inquiry.status !== 'closed') {
    const replyForm = document.createElement('form');
    replyForm.className = 'inquiry-reply-form';
    const label = document.createElement('label');
    label.textContent = inquiry.status === 'responded' ? 'Update your response' : 'Reply to buyer';
    const responseInput = document.createElement('textarea');
    responseInput.name = 'sellerResponse';
    responseInput.maxLength = 2000;
    responseInput.minLength = 2;
    responseInput.required = true;
    responseInput.placeholder = 'Write a helpful response to the buyer.';
    responseInput.value = inquiry.sellerResponse || '';
    label.append(responseInput);
    const submit = document.createElement('button');
    submit.className = 'btn btn-brand';
    submit.type = 'submit';
    submit.textContent = inquiry.status === 'responded' ? 'Update response' : 'Send response';
    replyForm.append(label, submit);
    replyForm.addEventListener('submit', (event) => {
      event.preventDefault();
      updateSellerInquiry(inquiry, 'responded', responseInput.value, submit);
    });
    actions.append(replyForm);

    const close = document.createElement('button');
    close.className = 'is-close';
    close.type = 'button';
    close.textContent = 'Close inquiry';
    close.addEventListener('click', () => updateSellerInquiry(inquiry, 'closed', '', close));
    actions.append(close);
  }

  card.append(main, actions);
  return card;
}

async function loadSellerInquiries() {
  inquiryList.setAttribute('aria-busy', 'true');
  try {
    const data = await requestJson('/api/seller/inquiries');
    if (data.inquiries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'inquiry-empty';
      empty.textContent = 'There are no buyer inquiries for your listings yet.';
      inquiryList.replaceChildren(empty);
    } else {
      inquiryList.replaceChildren(...data.inquiries.map(createSellerInquiryCard));
    }
  } catch (error) {
    showInquiryNotice(error.message || 'Unable to load buyer inquiries.');
    const failure = document.createElement('p');
    failure.className = 'inquiry-empty';
    failure.textContent = 'Buyer inquiries could not be loaded. Please try again.';
    inquiryList.replaceChildren(failure);
  } finally {
    inquiryList.setAttribute('aria-busy', 'false');
  }
}

async function updateSellerInquiry(inquiry, status, sellerResponse, button) {
  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    await requestJson(`/api/seller/inquiries/${encodeURIComponent(inquiry.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ status, sellerResponse })
    });
    await loadSellerInquiries();
    showInquiryNotice(status === 'responded' ? 'Your response was sent to the buyer.' : 'Inquiry closed.', true);
  } catch (error) {
    showInquiryNotice(error.message || 'Unable to update this inquiry.');
    button.disabled = false;
  }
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
    showNotice(error.message || 'Unable to log out. Please try again.');
    button.disabled = false;
  }
}

imageInput.addEventListener('change', () => {
  if (currentImageUrl) {
    URL.revokeObjectURL(currentImageUrl);
    currentImageUrl = undefined;
  }

  const file = imageInput.files[0];
  if (!file) {
    imagePreview.replaceChildren();
    imagePreview.hidden = true;
    return;
  }

  currentImageUrl = URL.createObjectURL(file);
  const image = document.createElement('img');
  image.src = currentImageUrl;
  image.alt = 'Selected product image preview';
  imagePreview.replaceChildren(image);
  imagePreview.hidden = false;
});

listingForm.addEventListener('submit', submitListing);
cancelEditButton.addEventListener('click', resetForm);
document.querySelector('#refresh-listings').addEventListener('click', loadProducts);
document.querySelector('#refresh-inquiries').addEventListener('click', loadSellerInquiries);
document.querySelector('#logout-form').addEventListener('submit', logout);

async function initializeDashboard() {
  try {
    await Promise.all([loadSellerProfile(), loadCategories()]);
    await Promise.all([loadProducts(), loadSellerInquiries()]);
  } catch (error) {
    showNotice(error.message || 'Unable to load the seller dashboard.');
  }
}

initializeDashboard();
