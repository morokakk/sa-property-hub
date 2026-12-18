-- ============================================================================
-- Migration: 20261224_portfolio_groups.sql
-- Purpose:   Property Manager Phase 4 — Portfolio Groups.
--            Adds optional text column portfolio_group on public.properties
--            so owners can organise active rental properties into collapsible
--            folders and delegate groups in one step.
-- Security:  POPIA-safe — public.get_public_tenant_statement() uses an
--            explicit allow-list projection and never exposes portfolio_group.
-- ============================================================================

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS portfolio_group text;

NOTIFY pgrst, 'reload schema';
