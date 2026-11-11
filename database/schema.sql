CREATE DATABASE IF NOT EXISTS agro_connect_market
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE agro_connect_market;

CREATE TABLE IF NOT EXISTS sessions (
  session_id VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  expires INT UNSIGNED NOT NULL,
  data MEDIUMTEXT NOT NULL,
  PRIMARY KEY (session_id),
  KEY idx_sessions_expires (expires)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
  phone VARCHAR(25) NULL,
  state VARCHAR(100) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_active (role, is_active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
  id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(40) NOT NULL,
  group_name ENUM('grains', 'legumes') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_name (name),
  KEY idx_categories_group_active (group_name, is_active),
  CONSTRAINT chk_categories_allowed_values CHECK (
    (group_name = 'grains' AND name IN ('Maize', 'Rice', 'Millet', 'Sorghum', 'Wheat'))
    OR
    (group_name = 'legumes' AND name IN ('Beans', 'Cowpeas', 'Groundnuts', 'Soybeans', 'Bambara nuts'))
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS products (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  seller_id BIGINT UNSIGNED NOT NULL,
  category_id SMALLINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  quantity DECIMAL(12, 2) NOT NULL,
  quantity_unit ENUM('kg', 'tonne', 'bag') NOT NULL,
  price_per_unit DECIMAL(12, 2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  state VARCHAR(100) NOT NULL,
  local_government_area VARCHAR(100) NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  availability ENUM('available', 'unavailable') NOT NULL DEFAULT 'available',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_products_seller (seller_id),
  KEY idx_products_category_status (category_id, status, availability),
  KEY idx_products_price (price_per_unit),
  KEY idx_products_state (state),
  CONSTRAINT chk_products_quantity CHECK (quantity >= 0),
  CONSTRAINT chk_products_price CHECK (price_per_unit >= 0),
  CONSTRAINT chk_products_currency CHECK (currency = 'NGN'),
  CONSTRAINT fk_products_seller FOREIGN KEY (seller_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id)
    REFERENCES categories (id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_images (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NOT NULL,
  image_path VARCHAR(500) NOT NULL,
  alt_text VARCHAR(180) NULL,
  display_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_product_images_product_order (product_id, display_order),
  CONSTRAINT fk_product_images_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inquiries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id BIGINT UNSIGNED NULL,
  buyer_id BIGINT UNSIGNED NULL,
  seller_id BIGINT UNSIGNED NULL,
  product_name_snapshot VARCHAR(120) NOT NULL,
  buyer_name_snapshot VARCHAR(120) NOT NULL,
  seller_name_snapshot VARCHAR(120) NOT NULL,
  requested_quantity DECIMAL(12, 2) NULL,
  message TEXT NOT NULL,
  seller_response TEXT NULL,
  status ENUM('new', 'responded', 'closed') NOT NULL DEFAULT 'new',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_inquiries_buyer_created (buyer_id, created_at),
  KEY idx_inquiries_seller_status (seller_id, status, created_at),
  CONSTRAINT chk_inquiries_quantity CHECK (requested_quantity IS NULL OR requested_quantity > 0),
  CONSTRAINT fk_inquiries_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_inquiries_buyer_set_null FOREIGN KEY (buyer_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_inquiries_seller_set_null FOREIGN KEY (seller_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  inquiry_id BIGINT UNSIGNED NULL,
  product_id BIGINT UNSIGNED NULL,
  type ENUM('new_inquiry', 'inquiry_update', 'listing_approved', 'listing_rejected', 'system') NOT NULL,
  message VARCHAR(500) NOT NULL,
  read_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notifications_user_unread (user_id, read_at, created_at),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_notifications_inquiry FOREIGN KEY (inquiry_id)
    REFERENCES inquiries (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_notifications_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO categories (name, group_name)
VALUES
  ('Maize', 'grains'),
  ('Rice', 'grains'),
  ('Millet', 'grains'),
  ('Sorghum', 'grains'),
  ('Wheat', 'grains'),
  ('Beans', 'legumes'),
  ('Cowpeas', 'legumes'),
  ('Groundnuts', 'legumes'),
  ('Soybeans', 'legumes'),
  ('Bambara nuts', 'legumes')
ON DUPLICATE KEY UPDATE group_name = VALUES(group_name);
