const PRODUCT_GROUPS = new Set(['grains', 'legumes']);
const PAGE_SIZE = 12;

function escapeLikeValue(value) {
  return value.replace(/[!%_]/g, '!$&');
}

function parseMarketplaceFilters(query) {
  const filters = {};

  if (query.sort !== undefined) {
    if (typeof query.sort !== 'string' || !['newest', 'price-low', 'price-high'].includes(query.sort)) {
      return { error: 'Choose a valid product sort order.' };
    }
    filters.sort = query.sort;
  } else {
    filters.sort = 'newest';
  }

  if (query.q !== undefined) {
    if (typeof query.q !== 'string' || query.q.trim().length > 100) {
      return { error: 'Search terms must be 100 characters or fewer.' };
    }
    if (query.q.trim()) {
      filters.search = query.q.trim();
    }
  }

  if (query.category !== undefined) {
    if (typeof query.category !== 'string' || query.category.trim().length > 40) {
      return { error: 'Choose a valid product category.' };
    }
    if (query.category.trim()) {
      filters.category = query.category.trim();
    }
  }

  if (query.group !== undefined) {
    if (typeof query.group !== 'string' || !PRODUCT_GROUPS.has(query.group)) {
      return { error: 'Choose grains or legumes as the product group.' };
    }
    filters.group = query.group;
  }

  if (query.location !== undefined) {
    if (typeof query.location !== 'string' || query.location.trim().length > 100) {
      return { error: 'Location must be 100 characters or fewer.' };
    }
    if (query.location.trim()) {
      filters.location = query.location.trim();
    }
  }

  for (const field of ['minPrice', 'maxPrice']) {
    if (query[field] !== undefined && query[field] !== '') {
      if (typeof query[field] !== 'string' || !/^\d{1,10}(?:\.\d{1,2})?$/.test(query[field])) {
        return { error: `${field === 'minPrice' ? 'Minimum' : 'Maximum'} price must be a valid Naira amount.` };
      }
      filters[field] = Number(query[field]);
    }
  }

  if (filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice) {
    return { error: 'Minimum price cannot be greater than maximum price.' };
  }

  const pageValue = query.page === undefined ? '1' : query.page;
  if (typeof pageValue !== 'string' || !/^[1-9]\d{0,5}$/.test(pageValue)) {
    return { error: 'Page must be a positive whole number.' };
  }
  if (Number(pageValue) > 10000) {
    return { error: 'Page number is too large.' };
  }
  filters.page = Number(pageValue);
  filters.pageSize = PAGE_SIZE;
  filters.offset = (filters.page - 1) * PAGE_SIZE;

  return { filters };
}

function buildMarketplaceWhere(filters) {
  const conditions = [
    "p.status = 'approved'",
    "p.availability = 'available'",
    'u.is_active = TRUE',
    'c.is_active = TRUE'
  ];
  const parameters = [];

  if (filters.search) {
    const searchTerm = `%${escapeLikeValue(filters.search)}%`;
    conditions.push("(p.name LIKE ? ESCAPE '!' OR p.description LIKE ? ESCAPE '!' OR c.name LIKE ? ESCAPE '!')");
    parameters.push(searchTerm, searchTerm, searchTerm);
  }
  if (filters.category) {
    conditions.push('c.name = ?');
    parameters.push(filters.category);
  }
  if (filters.group) {
    conditions.push('c.group_name = ?');
    parameters.push(filters.group);
  }
  if (filters.location) {
    conditions.push("(p.state LIKE ? ESCAPE '!' OR p.local_government_area LIKE ? ESCAPE '!')");
    const locationTerm = `%${escapeLikeValue(filters.location)}%`;
    parameters.push(locationTerm, locationTerm);
  }
  if (filters.minPrice !== undefined) {
    conditions.push('p.price_per_unit >= ?');
    parameters.push(filters.minPrice);
  }
  if (filters.maxPrice !== undefined) {
    conditions.push('p.price_per_unit <= ?');
    parameters.push(filters.maxPrice);
  }

  return {
    sql: conditions.join(' AND '),
    parameters,
    orderBy: filters.sort === 'price-low'
      ? 'p.price_per_unit ASC, p.created_at DESC, p.id DESC'
      : filters.sort === 'price-high'
        ? 'p.price_per_unit DESC, p.created_at DESC, p.id DESC'
        : 'p.created_at DESC, p.id DESC'
  };
}

module.exports = { parseMarketplaceFilters, buildMarketplaceWhere, escapeLikeValue, PAGE_SIZE };
