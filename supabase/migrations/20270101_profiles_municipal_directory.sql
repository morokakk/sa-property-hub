-- Clean-Sweep Consolidation Batch A (S3-03):
-- Persist user-editable municipalDirectory on public.profiles for cross-device cloud sync parity.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS municipal_directory jsonb DEFAULT NULL;

NOTIFY pgrst, 'reload schema';
