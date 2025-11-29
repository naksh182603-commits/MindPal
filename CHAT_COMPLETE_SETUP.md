# 🚀 Complete Chat Setup Guide

## Current Status

✅ **Code is Ready** - All React components and API functions are implemented correctly
❌ **Database Policies Missing** - RLS policies for `therapist_chat` table need to be applied

## What's Happening

### When User Sends Message:
1. ✅ Message input field works
2. ✅ Send button appears
3. ❌ Message doesn't save because RLS blocks the INSERT
4. ❌ Real-time subscription can't receive messages because SELECT is also blocked

### Error You See in Console:
```
Error sending message: 
{
  "code": "PGRST301",
  "message": "new row violates row-level security policy"
}
```

## 🔧 Fix: Enable RLS Policies (5 minutes)

### Prerequisite:
- Access to Supabase Dashboard for your project
- Admin or Editor role in the Supabase project

### Steps:

#### 1. Go to Supabase SQL Editor
```
1. Visit https://app.supabase.com
2. Select your "MindPal" project
3. Click "SQL Editor" in the left sidebar
4. Click "+ New Query"
```

#### 2. Copy This SQL:
```sql
-- Enable RLS on therapist_chat table
ALTER TABLE IF EXISTS public.therapist_chat ENABLE ROW LEVEL SECURITY;

-- Policy 1: Allow INSERT (send messages)
DROP POLICY IF EXISTS allow_insert_chat_messages ON public.therapist_chat;
CREATE POLICY allow_insert_chat_messages ON public.therapist_chat
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = sender_id);

-- Policy 2: Allow SELECT (read messages)
DROP POLICY IF EXISTS allow_select_chat_messages ON public.therapist_chat;
CREATE POLICY allow_select_chat_messages ON public.therapist_chat
  FOR SELECT
  TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
```

#### 3. Execute Query
- Click the blue **"Run"** button
- Wait for "Success" or "No rows affected"
- Look for ✓ in the result area

#### 4. Verify Success
```
You should see:
✓ "No rows affected" or similar success message
✓ Query executed without errors
```

## ✅ After Setup: Test the Chat

### Test Flow:
1. **Refresh your browser** (Ctrl+R or Cmd+R)
2. **Open DevTools** (F12)
3. **Go to Console tab**
4. **Send a test message**
5. **Check for these outcomes:**

### ✓ Success Indicators:
```
Console logs you should see:
✓ "Sending message: { chatId, senderId, receiverId, message }"
✓ "Message sent successfully"
✓ "New message received: { id, message, ... }"
✓ Message appears in chat instantly
✓ Other user sees message in real-time
```

### ❌ Troubleshooting:

**Issue: Error "policy does not exist"**
- Solution: Refresh browser and try again
- The policy needs time to register

**Issue: Error "violates row-level security policy"**
- Solution: Make sure RLS is enabled (run the ALTER TABLE command again)
- Verify you're in the right Supabase project

**Issue: Message appears but other user doesn't see it**
- Solution: Check that `receiver_id` is correct in the chat ID format
- Format should be: `userId-therapistId`

**Issue: No "New message received" log**
- Solution: Subscription might not be active
- Try reopening the chat window

## 🏗️ Architecture Overview

### Database Schema:
```
therapist_chat table:
├── id (UUID) - Primary key
├── chat_id (String) - Format: "{userId}-{therapistId}"
├── sender_id (UUID) - User sending message (must match auth.uid())
├── receiver_id (UUID) - User receiving message
├── message (Text) - Message content
└── created_at (Timestamp) - When message was sent

RLS Policies:
├── INSERT: auth.uid() = sender_id ✓ Can only send as yourself
└── SELECT: auth.uid() = sender_id OR receiver_id ✓ Can only read your chats
```

### Real-Time Flow:
```
User sends message:
1. onClick handleSend()
2. Call sendMessage() API
3. INSERT into therapist_chat (with RLS check)
4. Database fires INSERT event
5. Supabase broadcasts to subscribed clients
6. subscribeToChat() receives notification
7. Message appears instantly for both users

No polling needed - true real-time ✓
```

### Component Flow:
```
TherapistList.tsx
  └─ "Open Chat" button clicked
     └─ navigate("/chat/{userId}-{therapistId}")
        └─ App.tsx routes to ChatWrapper
           └─ Extracts chatId and props
              └─ Renders TherapistChat component
                 ├─ useEffect: fetchMessages() and subscribeToChat()
                 ├─ Input field for typing
                 ├─ Send button calls handleSend()
                 └─ Messages display with timestamps

TherapistDashboard.tsx
  └─ "Open Chat" button on request
     └─ Same navigation flow above
```

## 📱 User Flow After RLS is Enabled:

### User Perspective:
1. User logs in as regular user
2. Sees "Available Therapists" page
3. Sends connection request to therapist
4. Sees "⏳ Request Pending" badge
5. **[Therapist accepts]**
6. Badge changes to "✓ Connection Accepted"
7. **[GREEN BOX appears with "💬 Open Chat" button]**
8. Clicks button → Chat opens
9. Types message and presses Enter
10. **Message appears immediately**
11. Sees therapist's reply in real-time

### Therapist Perspective:
1. Therapist logs in
2. Goes to dashboard
3. Sees "Pending Requests" with user's name
4. Clicks "Accept & Chat"
5. Chat opens showing the user's message (if any)
6. Types response
7. **Message appears immediately for user**
8. Real-time conversation continues

## 🔐 Security Guarantees After RLS:

✓ Users can only send messages FROM themselves (sender_id = auth.uid())
✓ Users can only read messages they're part of (sender OR receiver)
✓ Users CANNOT see other people's private chats
✓ Users CANNOT impersonate someone else
✓ All operations are authenticated (no anonymous access)
✓ Database enforces security at the table level (not just app level)

## 📊 What the Policies Allow:

| Operation | User | Therapist | Allowed? |
|-----------|------|-----------|----------|
| Send message (INSERT) | Must be sender_id | Must be sender_id | ✓ If auth.uid() = sender_id |
| Read messages (SELECT) | If sender or receiver | If sender or receiver | ✓ If involved in chat |
| Update message (UPDATE) | Not needed | Not needed | ❌ Messages immutable |
| Delete message (DELETE) | Not needed | Not needed | ❌ Messages permanent |

## 🎯 Expected Behavior After Setup:

### ✅ Working Features:
- User sends message → Appears immediately for user
- User sends message → Appears immediately for therapist
- Therapist sends message → Appears immediately for user
- Both see timestamps
- No page refresh needed
- Real-time updates
- Message history loads on page open

### ❌ Expected Limitations (By Design):
- Cannot edit sent messages (immutable)
- Cannot delete sent messages (permanent)
- Cannot see other users' chats (secure)
- Cannot send messages if not authenticated
- Cannot send from someone else's ID

## 🚦 Status Check

Run this in browser console after applying RLS:

```javascript
// Check if you can send a message
// Open chat, type a message, and check console for:
// "Sending message: ..."
// "Message sent successfully"
```

If you see these logs, RLS is working! ✓

## 📞 Still Need Help?

If chat still doesn't work after applying RLS:
1. Check browser console (F12) for specific error message
2. Verify RLS policies were created (check Supabase → Authentication → Policies)
3. Make sure you're signed in (check auth.uid() in console)
4. Refresh page completely (Ctrl+Shift+R to clear cache)
5. Try a fresh chat by opening/closing window

## ✨ Final Checklist

Before considering chat complete:

- [ ] RLS policies applied in Supabase SQL Editor
- [ ] No errors in browser console
- [ ] User can send message
- [ ] Message appears for user immediately
- [ ] Message appears for therapist in real-time
- [ ] Therapist can reply
- [ ] Reply appears for user immediately
- [ ] Message history loads when reopening chat
- [ ] Timestamps are correct
- [ ] Both users see each other's messages with correct styling

---

**Next Action**: Go to Supabase SQL Editor and run the SQL above to enable chat! 🚀
