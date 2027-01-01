-- Migration: 20270105_investment_node_id_parity.sql
-- Description: Add nullable investment_node_id text column to properties, flips, and opportunities
--              for canonical SA investment node parity with public.developments.

ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS investment_node_id text DEFAULT NULL;
ALTER TABLE public.flips ADD COLUMN IF NOT EXISTS investment_node_id text DEFAULT NULL;
ALTER TABLE public.opportunities ADD COLUMN IF NOT EXISTS investment_node_id text DEFAULT NULL;

NOTIFY pgrst, 'reload schema';
