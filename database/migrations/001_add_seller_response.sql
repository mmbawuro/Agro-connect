USE agro_connect_market;

ALTER TABLE inquiries
  ADD COLUMN seller_response TEXT NULL AFTER message;
