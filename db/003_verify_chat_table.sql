-- Verify and fix therapist_chat table structure

-- Check if therapist_chat table exists and has correct columns
-- Run this to verify the table structure

SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'therapist_chat' 
ORDER BY ordinal_position;

-- If the table doesn't exist or needs updating, run this:

CREATE TABLE IF NOT EXISTS public.therapist_chat (
  id BIGSERIAL PRIMARY KEY,
  chat_id TEXT NOT NULL,  -- Changed from UUID to TEXT to support our format
  sender_id UUID NOT NULL,
  receiver_id UUID NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  -- Add indexes for performance
  CONSTRAINT fk_sender FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT fk_receiver FOREIGN KEY (receiver_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Create indexes for faster queries
CREATE INDEX IF NOT EXISTS idx_therapist_chat_chat_id ON public.therapist_chat(chat_id);
CREATE INDEX IF NOT EXISTS idx_therapist_chat_sender_id ON public.therapist_chat(sender_id);
CREATE INDEX IF NOT EXISTS idx_therapist_chat_receiver_id ON public.therapist_chat(receiver_id);
CREATE INDEX IF NOT EXISTS idx_therapist_chat_created_at ON public.therapist_chat(created_at);

-- Enable RLS
ALTER TABLE public.therapist_chat ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
DROP POLICY IF EXISTS allow_insert_chat_messages ON public.therapist_chat;
CREATE POLICY allow_insert_chat_messages ON public.therapist_chat
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS allow_select_chat_messages ON public.therapist_chat;
CREATE POLICY allow_select_chat_messages ON public.therapist_chat
  FOR SELECT
  TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

-- Verify the setup
SELECT COUNT(*) FROM public.therapist_chat;
