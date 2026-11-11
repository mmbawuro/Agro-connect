USE agro_connect_market;

ALTER TABLE inquiries
  ADD COLUMN buyer_name_snapshot VARCHAR(120) NULL AFTER product_name_snapshot,
  ADD COLUMN seller_name_snapshot VARCHAR(120) NULL AFTER buyer_name_snapshot;

UPDATE inquiries i
JOIN users buyer ON buyer.id = i.buyer_id
JOIN users seller ON seller.id = i.seller_id
SET i.buyer_name_snapshot = buyer.full_name,
    i.seller_name_snapshot = seller.full_name;

ALTER TABLE inquiries
  MODIFY buyer_name_snapshot VARCHAR(120) NOT NULL,
  MODIFY seller_name_snapshot VARCHAR(120) NOT NULL,
  DROP FOREIGN KEY fk_inquiries_buyer,
  DROP FOREIGN KEY fk_inquiries_seller,
  MODIFY buyer_id BIGINT UNSIGNED NULL,
  MODIFY seller_id BIGINT UNSIGNED NULL;

ALTER TABLE inquiries
  ADD CONSTRAINT fk_inquiries_buyer_set_null FOREIGN KEY (buyer_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE inquiries
  ADD CONSTRAINT fk_inquiries_seller_set_null FOREIGN KEY (seller_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL;
