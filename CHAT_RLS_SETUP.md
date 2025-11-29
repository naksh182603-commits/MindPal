# Chat RLS Setup Required

## Problem
Messages sent in the therapist chat are not being saved because the `therapist_chat` table doesn't have Row Level Security (RLS) policies configured.

## Solution
You need to apply the RLS policies in Supabase for the `therapist_chat` table.

### Steps:
1. Go to [Supabase Dashboard](https://app.supabase.com)
2. Select your project
3. Go to **SQL Editor**
4. Create a new query
5. Copy and paste the SQL from `db/002_create_chat_rls_policies.sql`
6. Run the query

### The SQL will:
- Enable RLS on `therapist_chat` table
- Allow users to INSERT messages they are sending (auth.uid() = sender_id)
- Allow users to SELECT messages they are part of (sender or receiver)

### After applying:
- Users can send and receive chat messages
- Real-time subscriptions will work for new messages
- Both users and therapists can see their conversation history

### Quick Test:
1. User sends connection request to therapist
2. Therapist accepts (status changes to 'accepted')
3. User clicks "Open Chat" button
4. Send a message - should appear immediately
5. Check browser console (F12) for any errors

## File Location
`db/002_create_chat_rls_policies.sql`
