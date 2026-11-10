USE agro_connect_market;

ALTER TABLE users
  MODIFY role ENUM('buyer', 'seller', 'customer', 'admin') NOT NULL DEFAULT 'customer';

UPDATE users
SET role = 'customer'
WHERE role IN ('buyer', 'seller');

ALTER TABLE users
  MODIFY role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer';
