-- Migration: 20261229_auction_listings.sql
-- Description: Create public.auction_listings table for SA Sheriff & High-Street Auctions
--              synced from the GPW Legal B Google Sheet, with RLS restricted to authenticated
--              users and a SECURITY DEFINER count RPC for signed-out teaser preview.

CREATE TABLE IF NOT EXISTS public.auction_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text UNIQUE NOT NULL,
  gazette_number text NOT NULL,
  gazette_pub_date date,
  gazette_pdf_name text,
  auction_channel text NOT NULL CHECK (auction_channel IN ('Sheriff Auction', 'High-Street Auction')),
  case_or_master_ref text,
  auction_date date NOT NULL,
  auction_time text,
  province text NOT NULL,
  city_suburb text NOT NULL,
  physical_address text NOT NULL,
  erf_or_scheme_desc text,
  property_type text NOT NULL,
  extent_sqm integer NOT NULL DEFAULT 0,
  improvements_summary text,
  sheriff_or_auctioneer text NOT NULL,
  auction_venue text,
  reserve_price_zar numeric NOT NULL DEFAULT 0,
  reserve_status text NOT NULL CHECK (reserve_status IN ('Reserve Set', 'No Reserve', 'Undisclosed')),
  registration_fee_zar numeric NOT NULL DEFAULT 0,
  guarantee_days integer NOT NULL DEFAULT 21,
  known_arrears_zar numeric NOT NULL DEFAULT 0,
  est_omv_zar numeric,
  est_monthly_rent_zar numeric,
  attorney_contact text,
  sync_status text NOT NULL DEFAULT 'Verified' CHECK (sync_status IN ('New', 'Verified', 'Published', 'Expired', 'Cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes for common directory filters & sorting
CREATE INDEX IF NOT EXISTS idx_auction_listings_auction_date
  ON public.auction_listings (auction_date);

CREATE INDEX IF NOT EXISTS idx_auction_listings_province
  ON public.auction_listings (province);

CREATE INDEX IF NOT EXISTS idx_auction_listings_sheriff
  ON public.auction_listings (sheriff_or_auctioneer);

CREATE INDEX IF NOT EXISTS idx_auction_listings_sync_status
  ON public.auction_listings (sync_status);

-- Trigger to maintain updated_at timestamp
CREATE OR REPLACE FUNCTION public.set_auction_listings_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auction_listings_updated_at ON public.auction_listings;
CREATE TRIGGER trg_auction_listings_updated_at
  BEFORE UPDATE ON public.auction_listings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_auction_listings_updated_at();

-- Row-Level Security & least-privilege grants
ALTER TABLE public.auction_listings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.auction_listings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.auction_listings TO authenticated;

DROP POLICY IF EXISTS authenticated_read_published_auctions ON public.auction_listings;
CREATE POLICY authenticated_read_published_auctions
  ON public.auction_listings
  FOR SELECT
  TO authenticated
  USING (sync_status IN ('Verified', 'Published'));

-- Public teaser RPC: returns integer count of upcoming Verified/Published auctions
-- without exposing any listing row details to anonymous visitors.
CREATE OR REPLACE FUNCTION public.get_upcoming_auction_count()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COUNT(*)::integer
  FROM public.auction_listings
  WHERE sync_status IN ('Verified', 'Published')
    AND auction_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Johannesburg')::date;
$$;

REVOKE ALL ON FUNCTION public.get_upcoming_auction_count() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_upcoming_auction_count() TO anon, authenticated;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
