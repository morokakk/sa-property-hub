-- Migration: 20261228_harden_user_feedback_rls_and_constraints.sql
-- Description: Split user_feedback INSERT RLS for anon vs authenticated to prevent user_id spoofing
--              and enforce CHECK constraints bounding payload sizes against REST flooding.

-- Enforce strict write-only grants for client roles
REVOKE ALL ON public.user_feedback FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.user_feedback TO anon, authenticated;

-- Replace permissive single insert policy with role-scoped policies
DROP POLICY IF EXISTS user_feedback_insert_policy ON public.user_feedback;
DROP POLICY IF EXISTS user_feedback_anon_insert ON public.user_feedback;
DROP POLICY IF EXISTS user_feedback_authenticated_insert ON public.user_feedback;

CREATE POLICY user_feedback_anon_insert ON public.user_feedback
  FOR INSERT TO anon
  WITH CHECK (user_id IS NULL);

CREATE POLICY user_feedback_authenticated_insert ON public.user_feedback
  FOR INSERT TO authenticated
  WITH CHECK (user_id IS NULL OR user_id = (SELECT auth.uid()));

-- Add DoS/integrity CHECK constraints (idempotent drop-before-add)
ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_category_check;
ALTER TABLE public.user_feedback
  ADD CONSTRAINT user_feedback_category_check
  CHECK (category IN ('bug', 'feature', 'data_math', 'ux'));

ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_module_route_len_check;
ALTER TABLE public.user_feedback
  ADD CONSTRAINT user_feedback_module_route_len_check
  CHECK (char_length(module_route) <= 200);

ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_message_len_check;
ALTER TABLE public.user_feedback
  ADD CONSTRAINT user_feedback_message_len_check
  CHECK (char_length(message) BETWEEN 1 AND 5500);

ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_contact_len_check;
ALTER TABLE public.user_feedback
  ADD CONSTRAINT user_feedback_contact_len_check
  CHECK (contact_optional IS NULL OR char_length(contact_optional) <= 300);

ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_diagnostics_size_check;
ALTER TABLE public.user_feedback
  ADD CONSTRAINT user_feedback_diagnostics_size_check
  CHECK (octet_length(diagnostics::text) <= 8192);

-- Notify PostgREST to reload schema cache
NOTIFY pgrst, 'reload schema';
