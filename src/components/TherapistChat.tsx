import React, { useEffect, useState, useRef } from 'react';
import { fetchMessages, sendMessage, subscribeToChat, fetchUserName } from '../utils/therapistApi';
import { supabase } from '../utils/supabase/client';
import { Button } from './ui/button';

interface Props {
  chatId: string;
  therapistId: string;
  userId: string;
  onClose: () => void;
}

export const TherapistChat: React.FC<Props> = ({ chatId, therapistId, userId, onClose }) => {
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [otherUserName, setOtherUserName] = useState<string>('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Log props on mount to see what we're receiving
  useEffect(() => {
    console.log('[TherapistChat] Props received:', { chatId, therapistId, userId });
  }, [chatId, therapistId, userId]);

  // Extract the correct user IDs from chatId to ensure we have them right
  // chatId format: chat_<uuid>_<uuid> where UUIDs are 36 chars each
  useEffect(() => {
    if (chatId.startsWith('chat_')) {
      const remainder = chatId.replace('chat_', '');
      const id1 = remainder.substring(0, 36); // First UUID
      const id2 = remainder.substring(37, 73); // Second UUID
      
      // Now we have both IDs from the chatId itself
      // We can use these as the authoritative source
      console.log('[TherapistChat] Extracted from chatId:', { id1, id2, therapistId, userId });
    }
  }, [chatId, therapistId, userId]);

  // Auto-scroll to bottom when messages change
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    (async () => {
      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setCurrentUserId(user.id);
        console.log('TherapistChat currentUserId state:', user.id);
      }

      // Determine who the "other" user is and fetch their username
      // If current user is therapist, other is userId
      // If current user is not therapist, other is therapistId
      const otherUserId = user?.id === therapistId ? userId : therapistId;
      const username = await fetchUserName(otherUserId);
      setOtherUserName(username);

      // Fetch messages
      console.log('Fetching messages for chat:', chatId);
      const { data, error } = await fetchMessages(chatId);
      
      if (error) {
        console.error('Error fetching messages:', error);
      } else {
        console.log('Messages fetched:', data);
        setMessages(data || []);
      }
    })();

    // Subscribe to new messages
    console.log('Subscribing to chat:', chatId);
    const channel = subscribeToChat(chatId, (msg) => {
      console.log('New message received:', msg);
      // Add message to state immediately without waiting for currentUserId
      setMessages(prev => [...prev, msg]);
    });

    // Log channel status/object for debugging
    console.log('TherapistChat subscription channel:', channel);

    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [chatId]);

  useEffect(() => {
    // Print current user id whenever it changes to ensure auth matches sender_id/receiver_id
    console.log('TherapistChat currentUserId updated:', currentUserId);
  }, [currentUserId]);

  const handleSend = async () => {
    if (!input.trim()) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      alert('Please log in first');
      return;
    }
    
    console.log('Sending message:', {
      chatId,
      senderId: user.id,
      receiverId: user.id === therapistId ? userId : therapistId,
      message: input
    });
    
    const result = await sendMessage(
      chatId, 
      user.id, 
      user.id === therapistId ? userId : therapistId, 
      input
    );
    
    if ((result as any)?.error) {
      alert('Error sending message: ' + (result as any).error.message);
      console.error('Send error:', (result as any).error);
    } else {
      console.log('Message sent successfully');
      setInput('');
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSend();
    }
  };

  return (
    <div className="p-4 flex flex-col h-[500px] bg-white rounded-lg">
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        <h3 className="text-lg font-semibold">
          Chat with {otherUserName || 'Loading...'}
        </h3>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>

      {/* Messages container with fixed height and overflow */}
      <div className="flex-1 overflow-y-auto bg-gray-50 p-4 rounded mb-4 space-y-3 min-h-0">
        {messages.length === 0 ? (
          <div className="text-center text-gray-500 text-sm mt-8">
            No messages yet. Start the conversation!
          </div>
        ) : (
          messages.map((m: any) => {
            const isFromCurrentUser = m.sender_id === currentUserId;
            return (
              <div 
                key={m.id} 
                className={`p-3 rounded-lg max-w-[80%] ${
                  isFromCurrentUser 
                    ? 'bg-blue-100 ml-auto' 
                    : 'bg-gray-100'
                }`}
              >
                <div className="text-xs font-semibold text-gray-600 mb-1">
                  {isFromCurrentUser ? 'You' : otherUserName}
                </div>
                <div className="text-sm">{m.message}</div>
                <div className="text-xs text-gray-500 mt-1">
                  {new Date(m.created_at).toLocaleTimeString()}
                </div>
              </div>
            );
          })
        )}
        {/* Invisible div at the end for auto-scroll anchor */}
        <div ref={messagesEndRef} />
      </div>

      <div className="flex items-center space-x-2 flex-shrink-0">
        <input 
          value={input} 
          onChange={e => setInput(e.target.value)}
          onKeyPress={handleKeyPress}
          className="flex-1 p-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500" 
          placeholder="Type your message..." 
        />
        <Button 
          onClick={handleSend} 
          className="bg-teal-600 text-white hover:bg-teal-700"
          disabled={!input.trim()}
        >
          Send
        </Button>
      </div>
    </div>
  );
};