const featuredProducts = document.querySelector('#featured-products');
const accountActions = document.querySelector('#account-actions');
const homeGreetingBar = document.querySelector('#home-greeting-bar');
const homeGreeting = document.querySelector('#home-greeting');
const productCurrency = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 2
});

function showProductsMessage(message) {
  const notice = document.createElement('p');
  notice.className = 'products-message';
  notice.textContent = message;
  featuredProducts.replaceChildren(notice);
  featuredProducts.setAttribute('aria-busy', 'false');
}

function createProductCard(product) {
  const card = document.createElement('article');
  card.className = 'product-card';

  const imageWrap = document.createElement('div');
  imageWrap.className = 'product-image-wrap';

  if (product.imageUrl) {
    const image = document.createElement('img');
    image.className = 'product-image';
    image.src = product.imageUrl;
    image.alt = product.imageAlt || product.name;
    image.loading = 'lazy';
    image.addEventListener('error', () => {
      image.replaceWith(createImagePlaceholder());
    }, { once: true });
    imageWrap.append(image);
  } else {
    imageWrap.append(createImagePlaceholder());
  }

  const category = document.createElement('span');
  category.className = 'product-category';
  category.textContent = product.category;
  imageWrap.append(category);

  const body = document.createElement('div');
  body.className = 'product-card-body';

  const name = document.createElement('h3');
  const productLink = document.createElement('a');
  productLink.className = 'product-title-link';
  productLink.href = `./product.html?id=${encodeURIComponent(product.id)}`;
  productLink.textContent = product.name;
  name.append(productLink);

  const location = document.createElement('p');
  location.className = 'product-location';
  location.textContent = [product.localGovernmentArea, product.state].filter(Boolean).join(', ');

  const price = document.createElement('p');
  price.className = 'product-price';
  const numericPrice = Number(product.pricePerUnit);
  price.textContent = Number.isFinite(numericPrice)
    ? productCurrency.format(numericPrice)
    : 'Price on request';

  const unit = document.createElement('span');
  unit.className = 'product-unit';
  unit.textContent = ` / ${product.quantityUnit || 'unit'}`;
  price.append(unit);

  const seller = document.createElement('p');
  seller.className = 'product-seller';
  seller.textContent = product.sellerName ? `Listed by ${product.sellerName}` : 'Listed by a registered seller';

  body.append(name, location, price, seller);
  card.append(imageWrap, body);
  return card;
}

function createImagePlaceholder() {
  const placeholder = document.createElement('span');
  placeholder.className = 'product-image-placeholder';
  placeholder.textContent = 'No product image';
  return placeholder;
}

async function loadFeaturedProducts() {
  try {
    const response = await fetch('/api/products/featured', {
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) {
      throw new Error(`Featured products request failed with status ${response.status}`);
    }

    const data = await response.json();

    if (!Array.isArray(data.products)) {
      throw new Error('Featured products response did not contain a products array');
    }

    if (data.products.length === 0) {
      showProductsMessage('No products available yet. Products uploaded by registered sellers will appear here.');
      return;
    }

    featuredProducts.replaceChildren(...data.products.map(createProductCard));
    featuredProducts.setAttribute('aria-busy', 'false');
  } catch (error) {
    console.error('Unable to load featured products:', error);
    showProductsMessage('Featured products are temporarily unavailable. Please try again later.');
  }
}

async function loadAccountActions() {
  try {
    const response = await fetch('/api/auth/me', {
      headers: { Accept: 'application/json' }
    });

    if (response.status === 401) {
      return;
    }
    if (!response.ok) {
      throw new Error(`Account request failed with status ${response.status}`);
    }

    const data = await response.json();
    if (!data.user || !data.user.fullName || !data.user.role) {
      throw new Error('Account response did not contain a valid user');
    }

    homeGreeting.textContent = `Hi, ${data.user.fullName}`;
    homeGreetingBar.hidden = false;

    const destinations = data.user.role === 'admin'
      ? [['/admin/dashboard', 'Admin dashboard']]
      : [['/buyer/dashboard', 'Buy Grains'], ['/seller/dashboard', 'Sell Grains']];
    const dashboardLinks = destinations.map(([href, label]) => {
      const link = document.createElement('a');
      link.className = 'btn btn-login';
      link.href = href;
      link.textContent = label;
      return link;
    });

    const logout = document.createElement('form');
    logout.action = '/logout';
    logout.method = 'post';
    logout.className = 'logout-form';
    const logoutButton = document.createElement('button');
    logoutButton.className = 'btn btn-brand btn-sm';
    logoutButton.type = 'submit';
    logoutButton.textContent = 'Log out';
    logout.addEventListener('submit', async (event) => {
      event.preventDefault();
      logoutButton.disabled = true;
      try {
        const tokenResponse = await fetch('/api/auth/csrf-token', {
          headers: { Accept: 'application/json' }
        });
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
        logoutButton.disabled = false;
      }
    });
    logout.append(logoutButton);

    accountActions.replaceChildren(...dashboardLinks, logout);
  } catch (error) {
    console.error('Unable to load account actions:', error);
  }
}

document.querySelector('#current-year').textContent = String(new Date().getFullYear());
loadFeaturedProducts();
loadAccountActions();
