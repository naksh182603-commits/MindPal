-- 002_create_chat_rls_policies.sql
-- RLS setup for therapist_chat table to enable messaging

-- ============================================================================
-- THERAPIST_CHAT TABLE: Enable RLS and set policies
-- ============================================================================
ALTER TABLE IF EXISTS public.therapist_chat ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to INSERT messages (send a message)
-- User must be the sender
DROP POLICY IF EXISTS allow_insert_chat_messages ON public.therapist_chat;
CREATE POLICY allow_insert_chat_messages ON public.therapist_chat
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = sender_id);

-- Allow authenticated users to SELECT messages they are part of
-- (either sender or receiver)
DROP POLICY IF EXISTS allow_select_chat_messages ON public.therapist_chat;
CREATE POLICY allow_select_chat_messages ON public.therapist_chat
  FOR SELECT
  TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

-- ============================================================================
-- TEST & VERIFICATION
-- ============================================================================
-- After running this SQL, test by:
-- 1) User opens chat with therapist
-- 2) User sends a message (INSERT into therapist_chat)
-- 3) Therapist should receive the message in real-time (SELECT from therapist_chat)
-- 4) Check browser console for any 403 Forbidden errors
-- ============================================================================
