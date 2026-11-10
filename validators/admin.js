const { body, param } = require('express-validator');

const userIdParam = param('id')
  .isInt({ min: 1 }).withMessage('User was not found.')
  .toInt();

const productIdParam = param('id')
  .isInt({ min: 1 }).withMessage('Product listing was not found.')
  .toInt();

const categoryIdParam = param('id')
  .isInt({ min: 1 }).withMessage('Category was not found.')
  .toInt();

const userStatusValidator = body('isActive')
  .isBoolean().withMessage('Choose whether this account is active.')
  .toBoolean();

const productStatusValidator = body('status')
  .isIn(['approved', 'rejected']).withMessage('Choose approved or rejected.');

const categoryStatusValidator = body('isActive')
  .isBoolean().withMessage('Choose whether this category is active.')
  .toBoolean();

module.exports = {
  userIdParam,
  productIdParam,
  categoryIdParam,
  userStatusValidator,
  productStatusValidator,
  categoryStatusValidator
};
