ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS proposal_copy_overrides jsonb DEFAULT '{}'::jsonb;
NOTIFY pgrst, 'reload schema';
