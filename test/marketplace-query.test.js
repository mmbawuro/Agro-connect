const test = require('node:test');
const assert = require('node:assert/strict');
const { parseMarketplaceFilters, buildMarketplaceWhere, escapeLikeValue, PAGE_SIZE } = require('../models/marketplace-query');

test('marketplace filters accept grains, category, location, and Naira price ranges', () => {
  const result = parseMarketplaceFilters({
    group: 'grains',
    category: 'Maize',
    location: 'Kaduna',
    minPrice: '200.50',
    maxPrice: '900',
    page: '2',
    sort: 'price-low'
  });

  assert.equal(result.error, undefined);
  assert.equal(result.filters.page, 2);
  assert.equal(result.filters.pageSize, PAGE_SIZE);
  assert.equal(result.filters.offset, PAGE_SIZE);
  assert.equal(result.filters.sort, 'price-low');
});

test('marketplace filters reject unsupported categories groups and sort orders', () => {
  assert.match(parseMarketplaceFilters({ group: 'livestock' }).error, /grains or legumes/);
  assert.match(parseMarketplaceFilters({ sort: 'seller-email' }).error, /sort order/);
  assert.match(parseMarketplaceFilters({ category: ['Maize', 'Beans'] }).error, /category/);
});

test('marketplace filters reject invalid price ranges and query types', () => {
  assert.match(parseMarketplaceFilters({ minPrice: '1000', maxPrice: '100' }).error, /cannot be greater/);
  assert.match(parseMarketplaceFilters({ minPrice: '1e6' }).error, /valid Naira amount/);
  assert.match(parseMarketplaceFilters({ q: ['maize'] }).error, /Search terms/);
});

test('marketplace filters bound pagination to a safe maximum', () => {
  assert.match(parseMarketplaceFilters({ page: '0' }).error, /positive whole number/);
  assert.match(parseMarketplaceFilters({ page: '10001' }).error, /too large/);
});

test('marketplace SQL uses fixed visibility conditions and parameterized filter values', () => {
  const { filters } = parseMarketplaceFilters({
    q: 'maize',
    category: 'Maize',
    group: 'grains',
    location: 'Kaduna',
    minPrice: '100',
    maxPrice: '500'
  });
  const where = buildMarketplaceWhere(filters);

  assert.match(where.sql, /p\.status = 'approved'/);
  assert.match(where.sql, /p\.availability = 'available'/);
  assert.match(where.sql, /u\.is_active = TRUE/);
  assert.match(where.sql, /c\.is_active = TRUE/);
  assert.match(where.sql, /p\.name LIKE \?/);
  assert.doesNotMatch(where.sql, /maize|Kaduna/);
  assert.deepEqual(where.parameters, [
    '%maize%', '%maize%', '%maize%',
    'Maize', 'grains', '%Kaduna%', '%Kaduna%', 100, 500
  ]);
});

test('marketplace sort clauses come only from the server whitelist', () => {
  for (const [sort, expected] of [
    ['newest', 'p.created_at DESC, p.id DESC'],
    ['price-low', 'p.price_per_unit ASC, p.created_at DESC, p.id DESC'],
    ['price-high', 'p.price_per_unit DESC, p.created_at DESC, p.id DESC']
  ]) {
    const { filters } = parseMarketplaceFilters({ sort });
    assert.equal(buildMarketplaceWhere(filters).orderBy, expected);
  }
});

test('marketplace search treats SQL LIKE wildcard characters as literal text', () => {
  assert.equal(escapeLikeValue('maize_10%!'), 'maize!_10!%!!');
});
