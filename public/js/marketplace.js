const filterForm = document.querySelector('#marketplace-filters');
const productGrid = document.querySelector('#marketplace-products');
const resultsSummary = document.querySelector('#results-summary');
const notice = document.querySelector('#marketplace-notice');
const pagination = document.querySelector('#pagination');
const categorySelect = document.querySelector('#market-category');
const sortSelect = document.querySelector('#sort-order');
const currencyFormatter = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 2
});

let activePage = 1;
let totalPages = 0;
let currentProducts = [];

async function getJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

function showNotice(message) {
  notice.textContent = message;
  notice.classList.add('is-visible');
}

function clearNotice() {
  notice.textContent = '';
  notice.classList.remove('is-visible');
}

function setEmptyState(message) {
  const empty = document.createElement('p');
  empty.className = 'marketplace-empty';
  empty.textContent = message;
  productGrid.replaceChildren(empty);
}

function createProductCard(product) {
  const card = document.createElement('article');
  card.className = 'product-card';

  const detailUrl = `/product.html?id=${encodeURIComponent(product.id)}`;
  const imageWrap = document.createElement('div');
  imageWrap.className = 'product-image-wrap';
  if (product.imageUrl) {
    const image = document.createElement('img');
    image.className = 'product-image';
    image.src = product.imageUrl;
    image.alt = product.imageAlt || product.name;
    image.loading = 'lazy';
    image.addEventListener('error', () => {
      const placeholder = document.createElement('span');
      placeholder.className = 'product-image-placeholder';
      placeholder.textContent = 'Image unavailable';
      image.replaceWith(placeholder);
    }, { once: true });
    imageWrap.append(image);
  } else {
    const placeholder = document.createElement('span');
    placeholder.className = 'product-image-placeholder';
    placeholder.textContent = 'No product image';
    imageWrap.append(placeholder);
  }

  const category = document.createElement('span');
  category.className = 'product-category';
  category.textContent = product.category;
  imageWrap.append(category);

  const body = document.createElement('div');
  body.className = 'product-card-body';
  const heading = document.createElement('h3');
  const title = document.createElement('a');
  title.className = 'product-title-link';
  title.href = detailUrl;
  title.textContent = product.name;
  heading.append(title);

  const location = document.createElement('p');
  location.className = 'product-location';
  location.textContent = [product.localGovernmentArea, product.state].filter(Boolean).join(', ');

  const price = document.createElement('p');
  price.className = 'product-price';
  const numericPrice = Number(product.pricePerUnit);
  price.textContent = Number.isFinite(numericPrice) ? currencyFormatter.format(numericPrice) : 'Price on request';
  const unit = document.createElement('span');
  unit.className = 'product-unit';
  unit.textContent = ` / ${product.quantityUnit}`;
  price.append(unit);

  const seller = document.createElement('p');
  seller.className = 'product-seller';
  seller.textContent = `Listed by ${product.sellerName}`;

  const description = document.createElement('p');
  description.className = 'product-description-preview';
  description.textContent = product.description;

  const viewLink = document.createElement('a');
  viewLink.className = 'product-view-link';
  viewLink.href = detailUrl;
  viewLink.textContent = 'View product details →';

  body.append(heading, location, price, seller, description, viewLink);
  card.append(imageWrap, body);
  return card;
}

function getFilterParameters(page = 1) {
  const parameters = new URLSearchParams(new FormData(filterForm));
  parameters.set('page', String(page));
  parameters.set('sort', sortSelect.value);
  for (const [key, value] of [...parameters.entries()]) {
    if (!value) {
      parameters.delete(key);
    }
  }
  return parameters;
}

function syncUrl(page = 1) {
  const parameters = getFilterParameters(page);
  const query = parameters.toString();
  const marketplaceUrl = new URL(window.location.href);
  marketplaceUrl.search = query;
  window.history.replaceState(null, '', marketplaceUrl);
}

function renderPagination(page) {
  pagination.replaceChildren();
  pagination.hidden = totalPages <= 1;
  if (pagination.hidden) {
    return;
  }

  const addButton = (label, targetPage, disabled, current = false) => {
    const button = document.createElement('button');
    button.className = 'page-button';
    button.type = 'button';
    button.textContent = label;
    button.disabled = disabled;
    if (current) {
      button.setAttribute('aria-current', 'page');
    }
    button.addEventListener('click', () => loadProducts(targetPage));
    pagination.append(button);
  };

  addButton('Previous', page - 1, page <= 1);
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);
  for (let number = start; number <= end; number += 1) {
    addButton(String(number), number, number === page, number === page);
  }
  addButton('Next', page + 1, page >= totalPages);
}

async function loadCategories() {
  const data = await getJson('/api/products/categories');
  categorySelect.replaceChildren(new Option('All categories', ''));
  for (const category of data.categories) {
    categorySelect.append(new Option(category.name, category.name));
  }
}

async function loadProducts(page = 1) {
  clearNotice();
  productGrid.setAttribute('aria-busy', 'true');
  setEmptyState('Loading current listings...');

  const params = getFilterParameters(page);
  try {
    const data = await getJson(`/api/products?${params.toString()}`);
    if (!Array.isArray(data.products) || !data.pagination) {
      throw new Error('The marketplace returned an invalid response.');
    }

    currentProducts = data.products;
    activePage = data.pagination.page;
    totalPages = data.pagination.totalPages;
    if (currentProducts.length === 0) {
      setEmptyState('No approved products match your search yet. Try changing your filters or check back later.');
    } else {
      productGrid.replaceChildren(...currentProducts.map(createProductCard));
    }

    const total = data.pagination.total;
    resultsSummary.textContent = total === 1 ? '1 approved listing available' : `${total} approved listings available`;
    renderPagination(activePage);
    syncUrl(activePage);
  } catch (error) {
    console.error('Unable to load marketplace listings:', error);
    showNotice(error.message || 'Marketplace listings are temporarily unavailable.');
    resultsSummary.textContent = 'Listings could not be loaded.';
    pagination.hidden = true;
    setEmptyState('Marketplace listings are temporarily unavailable. Please try again later.');
  } finally {
    productGrid.setAttribute('aria-busy', 'false');
  }
}

function applyUrlFilters() {
  const params = new URLSearchParams(window.location.search);
  for (const key of ['q', 'group', 'minPrice', 'maxPrice', 'location']) {
    if (params.has(key)) {
      const field = filterForm.elements.namedItem(key);
      if (field) {
        field.value = params.get(key);
      }
      if (params.has('page') && /^[1-9]\d{0,4}$/.test(params.get('page'))) {
        activePage = Number(params.get('page'));
      }
    }
  }
  if (params.has('category')) {
    categorySelect.dataset.initialCategory = params.get('category');
  }
  if (params.has('sort') && ['newest', 'price-low', 'price-high'].includes(params.get('sort'))) {
    sortSelect.value = params.get('sort');
  }
}

async function loadAccountActions() {
  const accountActions = document.querySelector('#account-actions');
  if (!accountActions) {
    return;
  }
  try {
    const response = await fetch('/api/auth/me', { headers: { Accept: 'application/json' } });
    if (response.status === 401) {
      return;
    }
    if (!response.ok) {
      throw new Error(`Account request failed with status ${response.status}`);
    }
    const { user } = await response.json();
    if (!user || !user.fullName || !user.role) {
      throw new Error('Account response did not contain a valid user');
    }

    const greeting = document.createElement('span');
    greeting.className = 'nav-welcome';
    greeting.textContent = `Hi, ${user.fullName}`;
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
        const token = await getJson('/api/auth/csrf-token');
        const result = await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'X-CSRF-Token': token.csrfToken, Accept: 'application/json' }
        });
        if (!result.ok) {
          throw new Error(`Logout request failed with status ${result.status}`);
        }
        window.location.reload();
      } catch (error) {
        console.error('Unable to log out:', error);
        showNotice('Unable to log out. Please try again.');
        logout.disabled = false;
      }
    });
    accountActions.replaceChildren(greeting, ...dashboardLinks, logout);
  } catch (error) {
    console.error('Unable to load account actions:', error);
  }
}

filterForm.addEventListener('submit', (event) => {
  event.preventDefault();
  loadProducts(1);
});

sortSelect.addEventListener('change', () => loadProducts(1));

document.querySelector('#clear-filters').addEventListener('click', () => {
  filterForm.reset();
  sortSelect.value = 'newest';
  loadProducts(1);
});

document.querySelector('#current-year').textContent = String(new Date().getFullYear());
applyUrlFilters();

loadCategories().then(() => {
  if (categorySelect.dataset.initialCategory) {
    categorySelect.value = categorySelect.dataset.initialCategory;
  }
  loadProducts(activePage);
}).catch((error) => {
  console.error('Unable to load marketplace categories:', error);
  showNotice(error.message || 'Unable to load marketplace categories.');
  loadProducts(activePage);
});
loadAccountActions();
