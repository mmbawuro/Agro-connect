const { body } = require('express-validator');

const emailValidator = body('email')
  .isString().withMessage('Enter a valid email address.')
  .bail()
  .trim()
  .isEmail().withMessage('Enter a valid email address.')
  .bail()
  .normalizeEmail();

const registrationValidators = [
  body('fullName')
    .isString().withMessage('Enter your name.')
    .bail()
    .trim()
    .isLength({ min: 2, max: 120 }).withMessage('Name must be between 2 and 120 characters.'),
  emailValidator,
  body('password')
    .isString().withMessage('Enter a password.')
    .bail()
    .isLength({ min: 8, max: 72 }).withMessage('Password must be between 8 and 72 characters.')
    .custom((value) => Buffer.byteLength(value) <= 72)
    .withMessage('Password must not exceed 72 bytes.'),
  body('phone')
    .optional({ values: 'falsy' })
    .isString().withMessage('Enter a valid phone number.')
    .bail()
    .trim()
    .isLength({ min: 5, max: 25 }).withMessage('Phone number must be between 5 and 25 characters.'),
  body('state')
    .optional({ values: 'falsy' })
    .isString().withMessage('Enter a valid state.')
    .bail()
    .trim()
    .isLength({ min: 2, max: 100 }).withMessage('State must be between 2 and 100 characters.')
];

const loginValidators = [
  emailValidator,
  body('password')
    .isString().withMessage('Enter your password.')
    .bail()
    .isLength({ min: 1, max: 72 }).withMessage('Enter a valid password.')
];

module.exports = { registrationValidators, loginValidators };
