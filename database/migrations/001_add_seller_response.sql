USE railway;

ALTER TABLE inquiries
  ADD COLUMN seller_response TEXT NULL AFTER message;
