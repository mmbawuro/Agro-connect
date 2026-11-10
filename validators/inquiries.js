const { body, param } = require('express-validator');

const productIdParam = param('productId')
  .isInt({ min: 1 }).withMessage('Product listing was not found.')
  .toInt();

const inquiryIdParam = param('id')
  .isInt({ min: 1 }).withMessage('Inquiry was not found.')
  .toInt();

const createInquiryValidators = [
  body('message')
    .isString().withMessage('Write a message for the seller.')
    .bail()
    .trim()
    .isLength({ min: 10, max: 2000 }).withMessage('Message must be between 10 and 2,000 characters.'),
  body('requestedQuantity')
    .optional({ values: 'null' })
    .isFloat({ gt: 0, max: 9999999999.99 }).withMessage('Requested quantity must be greater than zero.')
    .bail()
    .trim()
];

const updateInquiryValidators = [
  body('status')
    .isIn(['responded', 'closed']).withMessage('Choose responded or closed as the inquiry status.'),
  body('sellerResponse')
    .if(body('status').equals('responded'))
    .isString().withMessage('Write a response to the buyer.')
    .bail()
    .trim()
    .isLength({ min: 2, max: 2000 }).withMessage('Response must be between 2 and 2,000 characters.')
    .bail()
];

module.exports = {
  productIdParam,
  inquiryIdParam,
  createInquiryValidators,
  updateInquiryValidators
};
