# 🔧 FIX: Enable Chat - Apply RLS Policies NOW

## ⚠️ WHY MESSAGES AREN'T WORKING

The `therapist_chat` table has NO security policies. The database is **blocking all message inserts with a 403 Forbidden error**.

## ✅ SOLUTION: Run This SQL in Supabase

### Step-by-Step:

1. **Go to Supabase Dashboard**
   - URL: https://app.supabase.com
   - Select your MindPal project

2. **Open SQL Editor**
   - Click "SQL Editor" in left sidebar
   - Click "New Query"

3. **Copy & Paste This SQL:**

```sql
-- Enable RLS on therapist_chat table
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
```

4. **Click "Run"** (green button)
   - Wait for success message
   - You should see: "No rows affected" or similar ✓

5. **Done!** 🎉

---

## 🧪 TEST IMMEDIATELY AFTER:

1. **Refresh the app** (http://localhost:3001/)
2. **Open Dev Console** (F12 → Console tab)
3. **Send a test message from user side**
4. **Check for these outcomes:**

### ✅ Success:
- Message appears immediately
- No errors in console
- Therapist sees message in real-time

### ❌ Still Broken:
- See error like `"policy 'allow_insert_chat_messages' for relation 'therapist_chat' does not exist"`
- **Solution**: Refresh browser and try again
- If still broken, check that you're in the right Supabase project

---

## 📝 What This SQL Does:

| Operation | Permission | Who Can Do It |
|-----------|-----------|---|
| **Send Message** (INSERT) | ✅ Allowed | User must be `sender_id` |
| **Read Message** (SELECT) | ✅ Allowed | If you're `sender_id` OR `receiver_id` |
| **Update Message** (UPDATE) | ❌ Not needed | Messages are immutable |
| **Delete Message** (DELETE) | ❌ Not needed | Can't delete messages |

---

## 🔐 Security:

- Users **cannot see** other people's private chats
- Users **can only send** messages FROM themselves
- Users **can only read** messages they're part of
- This is **secure by design** ✓

---

## ⏱️ Real-Time Setup:

After RLS is enabled:
1. Messages insert successfully ✓
2. Supabase fires `INSERT` event to subscribed clients ✓
3. Both user and therapist see message instantly ✓
4. No polling needed - true real-time ✓

---

**ACTION REQUIRED**: Run the SQL above in Supabase SQL Editor NOW to enable chat! 🚀
