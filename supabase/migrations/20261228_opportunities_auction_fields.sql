ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS auction_reserve_price_zar numeric,
  ADD COLUMN IF NOT EXISTS is_no_reserve_auction boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS sheriff_vat_registered boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS private_auction_commission_percent numeric,
  ADD COLUMN IF NOT EXISTS use_unknown_arrears_buffer boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS sheriff_office text,
  ADD COLUMN IF NOT EXISTS auction_date date,
  ADD COLUMN IF NOT EXISTS auction_registration_fee_zar numeric;
