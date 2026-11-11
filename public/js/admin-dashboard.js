const adminNotice = document.querySelector('#admin-notice');
const activityList = document.querySelector('#admin-activity');
const productList = document.querySelector('#admin-products');
const userList = document.querySelector('#admin-users');
const categoryList = document.querySelector('#admin-categories');
const pageState = { products: 1, users: 1 };
let currentAdminId = null;

function showNotice(message, success = false) {
  adminNotice.textContent = message;
  adminNotice.classList.add('is-visible');
  adminNotice.classList.toggle('is-success', success);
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

async function getCsrfToken() {
  const data = await requestJson('/api/auth/csrf-token');
  if (typeof data.csrfToken !== 'string') {
    throw new Error('Unable to initialize the secure action. Refresh and try again.');
  }
  return data.csrfToken;
}

function setMetric(id, value) {
  document.querySelector(id).textContent = Number(value || 0).toLocaleString('en-NG');
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function emptyMessage(message) {
  const empty = document.createElement('p');
  empty.className = 'admin-empty';
  empty.textContent = message;
  return empty;
}

async function loadProfile() {
  const data = await requestJson('/api/auth/me');
  currentAdminId = String(data.user.id);
  document.querySelector('#admin-greeting').textContent = `Welcome, ${data.user.fullName}`;
  document.querySelector('#admin-name').textContent = data.user.fullName;
}

async function loadOverview() {
  const data = await requestJson('/api/admin/overview');
  const users = data.metrics.users;
  const products = data.metrics.products;
  setMetric('#metric-users', users.customers);
  setMetric('#metric-products', products.total);
  setMetric('#metric-pending', products.pending);
  setMetric('#metric-approved', products.approved);
  setMetric('#metric-rejected', products.rejected);

  if (!data.activity.length) {
    activityList.replaceChildren(emptyMessage('No marketplace activity has been recorded yet.'));
    return;
  }
  activityList.replaceChildren(...data.activity.map((item) => {
    const row = document.createElement('article');
    row.className = 'admin-activity';
    const type = document.createElement('span');
    type.className = `admin-activity-type${item.activityType === 'inquiry' ? ' is-inquiry' : ''}`;
    type.textContent = item.activityType;
    const description = document.createElement('p');
    description.className = 'admin-activity-description';
    description.textContent = item.description;
    const date = document.createElement('time');
    date.dateTime = new Date(item.createdAt).toISOString();
    date.textContent = formatDate(item.createdAt);
    row.append(type, description, date);
    return row;
  }));
}

function setPagination(kind, pagination) {
  const container = document.querySelector(`#${kind}-pagination`);
  const label = document.querySelector(`#${kind}-page-label`);
  const previous = container.querySelector('[data-page="previous"]');
  const next = container.querySelector('[data-page="next"]');
  const pages = Math.max(1, pagination.totalPages);
  label.textContent = `Page ${pagination.page} of ${pages} · ${Number(pagination.total).toLocaleString('en-NG')} records`;
  previous.disabled = pagination.page <= 1;
  next.disabled = pagination.page >= pages;
  container.hidden = pages <= 1;
}

function getFilterQuery(form, page) {
  const params = new URLSearchParams(new FormData(form));
  params.set('page', String(page));
  return params.toString();
}

async function loadProducts() {
  productList.setAttribute('aria-busy', 'true');
  try {
    const query = getFilterQuery(document.querySelector('#product-filters'), pageState.products);
    const data = await requestJson(`/api/admin/products?${query}`);
    if (!data.products.length) {
      productList.replaceChildren(emptyMessage('No listings match these filters.'));
    } else {
      productList.replaceChildren(...data.products.map(renderProduct));
    }
    setPagination('product', data.pagination);
  } catch (error) {
    showNotice(error.message || 'Unable to load product listings.');
    productList.replaceChildren(emptyMessage('Product listings could not be loaded.'));
  } finally {
    productList.setAttribute('aria-busy', 'false');
  }
}

function renderProduct(product) {
  const card = document.createElement('article');
  card.className = 'admin-product-card';
  const imageWrap = document.createElement('div');
  imageWrap.className = 'admin-product-image';
  if (product.imageUrl) {
    const image = document.createElement('img');
    image.src = product.imageUrl;
    image.alt = product.name;
    image.addEventListener('error', () => {
      image.replaceWith(document.createTextNode('Image unavailable'));
    }, { once: true });
    imageWrap.append(image);
  } else {
    imageWrap.textContent = 'No image';
  }
  const info = document.createElement('div');
  info.className = 'admin-product-info';
  const titleRow = document.createElement('div');
  titleRow.className = 'admin-product-title';
  const title = document.createElement('h3');
  title.textContent = product.name;
  const status = document.createElement('span');
  status.className = `admin-status is-${product.status}`;
  status.textContent = product.status;
  titleRow.append(title, status);
  const meta = document.createElement('p');
  meta.className = 'admin-product-meta';
  meta.textContent = `${product.category} · Seller: ${product.sellerName} (${product.sellerEmail}) · ${product.quantity} ${product.quantityUnit} · ₦${Number(product.pricePerUnit).toLocaleString('en-NG')} / ${product.quantityUnit} · ${[product.localGovernmentArea, product.state].filter(Boolean).join(', ')}`;
  const description = document.createElement('p');
  description.className = 'admin-product-description';
  description.textContent = product.description;
  info.append(titleRow, meta, description);
  const actions = document.createElement('div');
  actions.className = 'admin-card-actions';
  if (product.status !== 'approved') {
    actions.append(actionButton('Approve', (button) => changeProductStatus(product, 'approved', button)));
  }
  if (product.status !== 'rejected') {
    actions.append(actionButton('Reject', (button) => changeProductStatus(product, 'rejected', button)));
  }
  actions.append(actionButton('Remove listing', (button) => removeProduct(product, button), true));
  card.append(imageWrap, info, actions);
  return card;
}

function actionButton(label, action, danger = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (danger) {
    button.className = 'is-danger';
  }
  button.addEventListener('click', () => action(button));
  return button;
}

async function changeProductStatus(product, status, button) {
  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    await requestJson(`/api/admin/products/${encodeURIComponent(product.id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ status })
    });
    await Promise.all([loadProducts(), loadOverview()]);
    showNotice(`“${product.name}” was ${status}.`, true);
  } catch (error) {
    showNotice(error.message || 'Unable to update listing moderation.');
    button.disabled = false;
  }
}

async function removeProduct(product, button) {
  if (!window.confirm(`Permanently remove "${product.name}" and its uploaded image?`)) {
    return;
  }
  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    await requestJson(`/api/admin/products/${encodeURIComponent(product.id)}`, {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': csrfToken }
    });
    await Promise.all([loadProducts(), loadOverview()]);
    showNotice(`“${product.name}” was removed from the marketplace.`, true);
  } catch (error) {
    showNotice(error.message || 'Unable to remove this listing.');
    button.disabled = false;
  }
}

async function loadUsers() {
  userList.setAttribute('aria-busy', 'true');
  try {
    const query = getFilterQuery(document.querySelector('#user-filters'), pageState.users);
    const data = await requestJson(`/api/admin/users?${query}`);
    if (!data.users.length) {
      userList.replaceChildren(emptyMessage('No user accounts match these filters.'));
    } else {
      userList.replaceChildren(...data.users.map(renderUser));
    }
    setPagination('user', data.pagination);
    return true;
  } catch (error) {
    showNotice(error.message || 'Unable to load user accounts.');
    userList.replaceChildren(emptyMessage('User accounts could not be loaded.'));
    return false;
  } finally {
    userList.setAttribute('aria-busy', 'false');
  }
}

function renderUser(user) {
  const card = document.createElement('article');
  card.className = 'admin-user-card';
  const main = document.createElement('div');
  main.className = 'admin-user-main';
  const heading = document.createElement('div');
  heading.className = 'admin-user-heading';
  const name = document.createElement('h3');
  name.textContent = user.fullName;
  const role = document.createElement('span');
  role.className = 'admin-role';
  role.textContent = user.role;
  const status = document.createElement('span');
  status.className = `admin-status is-${user.isActive ? 'active' : 'inactive'}`;
  status.textContent = user.isActive ? 'Active' : 'Inactive';
  heading.append(name, role, status);
  const meta = document.createElement('p');
  meta.className = 'admin-user-meta';
  meta.textContent = `${user.email}${user.phone ? ` · ${user.phone}` : ''}${user.state ? ` · ${user.state}` : ''}${user.role === 'customer' ? ` · ${user.productCount} listings` : ''} · Joined ${formatDate(user.createdAt)}`;
  main.append(heading, meta);
  const actions = document.createElement('div');
  actions.className = 'admin-card-actions';
  const button = actionButton(user.isActive ? 'Deactivate account' : 'Reactivate account', (control) => {
    updateUserStatus(user, !user.isActive, control);
  }, user.isActive);
  if (user.role === 'admin' && user.isActive && String(user.id) === currentAdminId) {
    button.disabled = true;
    button.title = 'You cannot deactivate your own administrator account.';
  }
  actions.append(button);
  const deleteButton = actionButton('Delete account', (control) => deleteUser(user, control), true);
  deleteButton.setAttribute('aria-label', `Delete account for ${user.fullName}`);
  if (String(user.id) === currentAdminId) {
    deleteButton.disabled = true;
    deleteButton.title = 'You cannot delete your own administrator account.';
  }
  actions.append(deleteButton);
  card.append(main, actions);
  return card;
}

async function deleteUser(user, button) {
  const accountLabel = `${user.fullName} (${user.email})`;
  if (!window.confirm(`Permanently delete ${accountLabel}?\n\nTheir product listings and account notifications will be removed. Inquiry messages and seller responses will be retained with the participant name recorded at the time.`)) {
    return;
  }

  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    await requestJson(`/api/admin/users/${encodeURIComponent(user.id)}`, {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': csrfToken }
    });
  } catch (error) {
    showNotice(error.message || 'Unable to delete this account.');
    button.disabled = false;
    return;
  }

  const [usersRefreshed, overviewResult] = await Promise.all([
    loadUsers(),
    loadOverview().then(() => ({ ok: true }), (error) => ({ ok: false, error }))
  ]);
  if (!usersRefreshed || !overviewResult.ok) {
    const detail = overviewResult.ok ? '' : ` ${overviewResult.error.message}`;
    showNotice(`${accountLabel} was deleted, but dashboard data could not be refreshed.${detail} Reload the page.`);
    return;
  }
  showNotice(`${accountLabel} was permanently deleted.`, true);
}

async function updateUserStatus(user, isActive, button) {
  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    await requestJson(`/api/admin/users/${encodeURIComponent(user.id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ isActive })
    });
    await Promise.all([loadUsers(), loadOverview()]);
    showNotice(`${user.fullName}'s account was ${isActive ? 'activated' : 'deactivated'}.`, true);
  } catch (error) {
    showNotice(error.message || 'Unable to update this account.');
    button.disabled = false;
  }
}

async function loadCategories() {
  categoryList.setAttribute('aria-busy', 'true');
  try {
    const data = await requestJson('/api/admin/categories');
    categoryList.replaceChildren(...data.categories.map(renderCategory));
  } catch (error) {
    showNotice(error.message || 'Unable to load product categories.');
    categoryList.replaceChildren(emptyMessage('Product categories could not be loaded.'));
  } finally {
    categoryList.setAttribute('aria-busy', 'false');
  }
}

function renderCategory(category) {
  const card = document.createElement('article');
  card.className = 'admin-category-card';
  const main = document.createElement('div');
  main.className = 'admin-category-main';
  const heading = document.createElement('div');
  heading.className = 'admin-category-heading';
  const name = document.createElement('h3');
  name.textContent = category.name;
  const group = document.createElement('span');
  group.className = 'admin-role';
  group.textContent = category.group;
  const status = document.createElement('span');
  status.className = `admin-status is-${category.isActive ? 'active' : 'inactive'}`;
  status.textContent = category.isActive ? 'Active' : 'Inactive';
  heading.append(name, group, status);
  const detail = document.createElement('p');
  detail.className = 'admin-user-meta';
  detail.textContent = `${category.productCount} associated listings`;
  main.append(heading, detail);
  const actions = document.createElement('div');
  actions.className = 'admin-card-actions';
  actions.append(actionButton(category.isActive ? 'Disable category' : 'Enable category', (button) => {
    updateCategoryStatus(category, !category.isActive, button);
  }, category.isActive));
  card.append(main, actions);
  return card;
}

async function updateCategoryStatus(category, isActive, button) {
  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    await requestJson(`/api/admin/categories/${encodeURIComponent(category.id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ isActive })
    });
    await Promise.all([loadCategories(), loadOverview()]);
    showNotice(`${category.name} category was ${isActive ? 'enabled' : 'disabled'}.`, true);
  } catch (error) {
    showNotice(error.message || 'Unable to update this category.');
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
    window.location.assign('/');
  } catch (error) {
    showNotice(error.message || 'Unable to log out. Please try again.');
    button.disabled = false;
  }
}

document.querySelector('#product-filters').addEventListener('submit', (event) => {
  event.preventDefault();
  pageState.products = 1;
  loadProducts();
});
document.querySelector('#user-filters').addEventListener('submit', (event) => {
  event.preventDefault();
  pageState.users = 1;
  loadUsers();
});
document.querySelector('#product-pagination').addEventListener('click', (event) => {
  const direction = event.target.closest('[data-page]')?.dataset.page;
  if (direction) {
    pageState.products += direction === 'next' ? 1 : -1;
    loadProducts();
  }
});
document.querySelector('#user-pagination').addEventListener('click', (event) => {
  const direction = event.target.closest('[data-page]')?.dataset.page;
  if (direction) {
    pageState.users += direction === 'next' ? 1 : -1;
    loadUsers();
  }
});
document.querySelector('#refresh-dashboard').addEventListener('click', () => {
  Promise.all([loadOverview(), loadProducts(), loadUsers(), loadCategories()])
    .catch((error) => showNotice(error.message || 'Unable to refresh the administrator dashboard.'));
});
document.querySelector('#logout-form').addEventListener('submit', logout);

window.setInterval(() => {
  if (document.visibilityState === 'visible') {
    loadOverview().catch((error) => showNotice(error.message || 'Unable to refresh administrator statistics.'));
  }
}, 60_000);

async function initializeDashboard() {
  try {
    await loadProfile();
    await Promise.all([loadOverview(), loadProducts(), loadUsers(), loadCategories()]);
  } catch (error) {
    showNotice(error.message || 'Unable to load the administrator dashboard.');
  }
}

initializeDashboard();
