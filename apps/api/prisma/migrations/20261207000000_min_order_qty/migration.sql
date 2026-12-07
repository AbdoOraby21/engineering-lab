-- Minimum order quantity per product (e.g. wires sold from 10 pieces)
ALTER TABLE "Product" ADD COLUMN "minOrderQty" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Product" ADD CONSTRAINT "Product_minOrderQty_positive" CHECK ("minOrderQty" >= 1);
