// src/utils/therapistApi.ts
import { supabase } from './supabase/client';

export const signUpUser = async (data: { email: string; password: string; role?: string; metadata?: any }) => {
  return await supabase.auth.signUp({
    email: data.email,
    password: data.password,
    options: {
      data: data.metadata || {},
    },
  });
};

export const signIn = async (data: { email: string; password: string }) => {
  return await supabase.auth.signInWithPassword({
    email: data.email,
    password: data.password,
  });
};

export const createTherapistProfile = async (profile: any) => {
  return await supabase.from('therapists').insert(profile);
};

export const fetchTherapists = async () => {
  return await supabase
    .from('therapists')
    .select('*')
    .order('rating', { ascending: false });
};

export const fetchTherapistRequestsFor = async (therapistId: string) => {
  // Try to fetch requests including user metadata. If the users relation is blocked
  // by RLS, fallback to fetching only therapist_requests rows.
  const res = await supabase
    .from('therapist_requests')
    .select('*, users(*)')
    .eq('therapist_id', therapistId)
    .order('created_at', { ascending: false });

  if ((res as any)?.error) {
    // Fallback without joining users
    return await supabase
      .from('therapist_requests')
      .select('*')
      .eq('therapist_id', therapistId)
      .order('created_at', { ascending: false });
  }

  return res;
};

// Fetch all requests sent BY a user to see their connection status with therapists
export const fetchUserRequestsSent = async (userId: string) => {
  return await supabase
    .from('therapist_requests')
    .select('*, therapists(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
};

export const updateRequestStatus = async (requestId: string, status: string) => {
  return await supabase
    .from('therapist_requests')
    .update({ status })
    .eq('id', requestId);
};

export const sendConnectionRequest = async (data: { user_id: string; therapist_id: string; message: string }) => {
  return await supabase.from('therapist_requests').insert({
    user_id: data.user_id,
    therapist_id: data.therapist_id,
    message: data.message,
    status: 'pending',
  });
};

export const fetchUserName = async (userId: string) => {
  const result = await supabase
    .from('users')
    .select('username')
    .eq('id', userId)
    .single();
  
  if (result.error) {
    console.error('[therapistApi.fetchUserName] Error fetching username for', userId, result.error);
    return 'User';
  }
  
  console.log('[therapistApi.fetchUserName] Fetched username for', userId, ':', result.data?.username);
  return result.data?.username || 'User';
};

export const fetchMessages = async (chatId: string) => {
  console.log('[therapistApi.fetchMessages] Fetching messages for chatId:', chatId);
  const result = await supabase
    .from('therapist_chat')
    .select('*')
    .eq('chat_id', chatId)
    .order('created_at', { ascending: true });
  
  console.log('[therapistApi.fetchMessages] Result:', result);
  if (result.data) {
    console.log('[therapistApi.fetchMessages] Found', result.data.length, 'messages');
    result.data.forEach((msg: any) => {
      console.log('  -', {
        id: msg.id,
        chat_id: msg.chat_id,
        sender_id: msg.sender_id,
        receiver_id: msg.receiver_id,
        message: msg.message,
        created_at: msg.created_at
      });
    });
  }
  return result;
};

export const sendMessage = async (chatId: string, senderId: string, receiverId: string, message: string) => {
  const result = await supabase.from('therapist_chat').insert({
    chat_id: chatId,
    sender_id: senderId,
    receiver_id: receiverId,
    message,
  });
  
  if ((result as any)?.error) {
    console.error('Error sending message:', (result as any).error);
  } else {
    console.log('Message sent successfully:', result);
  }
  
  return result;
};

export const subscribeToChat = (chatId: string, onMessage: (msg: any) => void) => {
  // Quote the chatId value in the Postgres filter so special characters
  // (hyphens, underscores) or leading numeric segments are handled correctly.
  // PostgREST expects string comparisons like: chat_id=eq.'chat_...'
  const filter = `chat_id=eq.'${chatId}'`;
  console.log('[therapistApi.subscribeToChat] Creating subscription with:');
  console.log('  chatId:', chatId);
  console.log('  filter:', filter);
  
  const channel = supabase
    .channel(`chat:${chatId}`)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'therapist_chat',
      filter,
    }, (payload) => {
      console.log('[therapistApi.subscribeToChat] INSERT event received:', payload);
      onMessage(payload.new);
    })
    .subscribe((status) => {
      console.log('[therapistApi.subscribeToChat] Subscription status:', status);
    });

  // Log channel info for debugging (status may be 'SUBSCRIBED' when ready)
  console.log('[therapistApi.subscribeToChat] Channel object created:', channel);
  return channel;
};