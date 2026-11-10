const { body, param } = require('express-validator');

const productFields = [
  body('categoryId')
    .isInt({ min: 1 }).withMessage('Choose a product category.')
    .toInt(),
  body('name')
    .isString().withMessage('Enter a product name.')
    .bail()
    .trim()
    .isLength({ min: 2, max: 120 }).withMessage('Product name must be between 2 and 120 characters.'),
  body('description')
    .isString().withMessage('Enter a product description.')
    .bail()
    .trim()
    .isLength({ min: 10, max: 3000 }).withMessage('Description must be between 10 and 3,000 characters.'),
  body('quantity')
    .isFloat({ gt: 0, max: 9999999999.99 }).withMessage('Quantity must be greater than zero.')
    .bail()
    .trim(),
  body('quantityUnit')
    .isIn(['kg', 'tonne', 'bag']).withMessage('Choose kg, tonne, or bag as the quantity unit.'),
  body('pricePerUnit')
    .isFloat({ gt: 0, max: 9999999999.99 }).withMessage('Price must be greater than zero.')
    .bail()
    .trim(),
  body('state')
    .isString().withMessage('Enter the state where the product is located.')
    .bail()
    .trim()
    .isLength({ min: 2, max: 100 }).withMessage('State must be between 2 and 100 characters.'),
  body('localGovernmentArea')
    .optional({ values: 'falsy' })
    .isString().withMessage('Enter a valid local government area.')
    .bail()
    .trim()
    .isLength({ min: 2, max: 100 }).withMessage('Local government area must be between 2 and 100 characters.')
];

const productIdParam = param('id')
  .isInt({ min: 1 }).withMessage('Product listing was not found.')
  .toInt();

module.exports = { productFields, productIdParam };
