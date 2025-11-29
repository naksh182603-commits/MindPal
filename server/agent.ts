import express, { Request, Response } from 'express';
import fetch from 'node-fetch';
import cors from 'cors';
import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';

const app = express();

// ============= CORS CONFIGURATION =============
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:5173', 'http://127.0.0.1:3000', 'http://127.0.0.1:3001'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());



// ============= ENVIRONMENT VARIABLES =============

const OPENAI_API_KEY = '';

const EMAIL_USER = 'codewinthnaksh@gmail.com';

const EMAIL_PASSWORD = 'golagola';

const EMAIL_FROM = process.env.EMAIL_FROM || EMAIL_USER;



const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;

const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;



if (!OPENAI_API_KEY) console.warn('⚠️ OPENAI_API_KEY not set in environment');

if (!EMAIL_USER || !EMAIL_PASSWORD) console.warn('⚠️ Email credentials not set (therapist alerts disabled)');

if (!SUPABASE_URL || !SUPABASE_KEY) console.warn('⚠️ Supabase credentials not set');



// Initialize Supabase client

const supabase = SUPABASE_URL && SUPABASE_KEY 

  ? createClient(SUPABASE_URL, SUPABASE_KEY)

  : null;



// Initialize email transporter

const emailTransporter = EMAIL_USER && EMAIL_PASSWORD

  ? nodemailer.createTransport({

      service: 'gmail',

      auth: {

        user: EMAIL_USER,

        pass: EMAIL_PASSWORD

      }

    })

  : null;



// ============= TYPES =============

interface SafetyCheckResult {

  isSafe: boolean;

  riskLevel: 'none' | 'low' | 'medium' | 'high';

  reason: string;

  buzzwordsDetected: string[];

}



interface QuestSuggestion {

  id: string;

  title: string;

  description: string;

  category: string;

  priority: 'low' | 'medium' | 'high';

  relatedMood: string;

  reward: number;

}

interface EmotionScore {
  label: string;
  score: number;
}

interface SentimentResult {
  mood: string;
  confidence: number;
  fineEmotions: EmotionScore[];
  sarcastic?: boolean;
  sarcasticConfidence?: number;
}

// ============= HUGGING FACE API CONFIGURATION =============
const VITE_HF_API_KEY = process.env.VITE_HF_API_KEY;
const HF_API_URL = 'https://router.huggingface.co/models';
const EMOTION_MODEL = 'j-hartmann/emotion-english-distilroberta-base';
const SARCASM_MODEL = 'helinivan/english-sarcasm-detector';

if (!VITE_HF_API_KEY) console.warn('⚠️ HF_API_KEY not set in environment');

// ============= HUGGING FACE HELPERS =============
async function callHuggingFaceAPI(modelName: string, text: string, retries = 3): Promise<any> {
  const url = `${HF_API_URL}/${modelName}`;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      console.log(`📤 Calling HF API (${modelName}, attempt ${attempt})...`);

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${VITE_HF_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: text,
          options: {
            wait_for_model: true,
          }
        }),
      }) as any;

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`❌ HF API Error (attempt ${attempt}):`, response.status, errorText);

        if (response.status === 503 && attempt < retries) {
          const waitTime = attempt * 2;
          console.log(`⏳ Model loading, retrying in ${waitTime} seconds...`);
          await new Promise(resolve => setTimeout(resolve, waitTime * 1000));
          continue;
        }

        throw new Error(`HTTP ${response.status}: ${errorText}`);
      }

      const result = await response.json();
      console.log(`✅ ${modelName} API response received`);
      return result;

    } catch (error) {
      console.error(`❌ Attempt ${attempt} failed for ${modelName}:`, error);

      if (attempt === retries) {
        throw error;
      }

      const waitTime = attempt;
      await new Promise(resolve => setTimeout(resolve, waitTime * 1000));
    }
  }
}

async function analyzeEmotions(text: string): Promise<EmotionScore[]> {
  try {
    const result = await callHuggingFaceAPI(EMOTION_MODEL, text);

    if (Array.isArray(result) && result.length > 0) {
      return result[0]
        .map((emotion: any) => ({
          label: emotion.label.toLowerCase(),
          score: emotion.score
        }))
        .sort((a: EmotionScore, b: EmotionScore) => b.score - a.score);
    }

    throw new Error('Unexpected response format from emotion model');
  } catch (error) {
    console.error('❌ Emotion analysis failed:', error);

    return [
      { label: 'neutral', score: 0.7 },
      { label: 'joy', score: 0.15 },
      { label: 'sadness', score: 0.15 }
    ];
  }
}

async function detectSarcasm(text: string): Promise<{ sarcastic: boolean; confidence: number }> {
  try {
    const result = await callHuggingFaceAPI(SARCASM_MODEL, text);

    if (Array.isArray(result) && result.length > 0) {
      const scores = result[0];

      const sarcasticScore = scores.find((s: any) =>
        s.label.toLowerCase().includes('sarcastic') && !s.label.toLowerCase().includes('not')
      );

      if (sarcasticScore) {
        return {
          sarcastic: sarcasticScore.score > 0.5,
          confidence: sarcasticScore.score
        };
      }

      const topScore = scores[0];
      return {
        sarcastic: topScore.label.toLowerCase().includes('sarcastic'),
        confidence: topScore.score
      };
    }

    throw new Error('Unexpected response format from sarcasm model');
  } catch (error) {
    console.error('❌ Sarcasm detection failed:', error);
    return { sarcastic: false, confidence: 0.5 };
  }
}

// ============= SENTIMENT ANALYSIS AGENT =============
async function runSentimentAnalysis(text: string): Promise<SentimentResult> {
  if (!text || text.trim().length < 5) {
    throw new Error('Text too short for analysis');
  }

  try {
    // Step 1: Run local HF tools (emotion + sarcasm detection)
    console.log('🔧 Running local analysis tools...');
    const [emotions, sarcasm] = await Promise.all([
      analyzeEmotions(text),
      detectSarcasm(text)
    ]);

    console.log('📊 Tool outputs - emotions:', emotions[0], 'sarcasm:', sarcasm);

    // Map HF emotion labels to standard mood labels
    const emotionToMood: Record<string, string> = {
      'joy': 'happy',
      'happiness': 'happy',
      'love': 'happy',
      'surprise': 'excited',
      'fear': 'anxious',
      'sadness': 'sad',
      'disgust': 'irritated',
      'anger': 'angry',
      'neutral': 'neutral'
    };

    const topEmotion = emotions[0]?.label.toLowerCase() ?? 'neutral';
    const mappedMood = emotionToMood[topEmotion] ?? topEmotion;

    // Step 2: Build sentiment result from HF outputs
    const result: SentimentResult = {
      mood: mappedMood,
      confidence: emotions[0]?.score ?? 0.5,
      fineEmotions: emotions,
      sarcastic: sarcasm.sarcastic,
      sarcasticConfidence: sarcasm.confidence
    };

    console.log('✅ Sentiment analysis complete:', result);
    return result;
  } catch (error) {
    console.error('❌ Sentiment analysis failed:', error);
    throw error;
  }
}



// ============= OPENAI HELPERS (Server-Side) =============



async function openaiChat(
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[],
  model = 'gpt-3.5-turbo'
): Promise<string> {
  if (!OPENAI_API_KEY) {
    throw new Error('OpenAI API key not configured');
  }

  try {
    console.log('🧠 Calling OpenAI API...');

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3,
        max_tokens: 1000
      })
    }) as any;

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ OpenAI API Error:', response.status, errorText);
      throw new Error(`OpenAI error ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content ?? '';
    console.log('✅ OpenAI response received');
    return content;
  } catch (error) {
    console.error('❌ OpenAI call failed:', error);
    throw error;
  }
}



// ============= THERAPIST ALERT AGENT =============



// Safety keywords for initial screening

const SAFETY_BUZZWORDS = [

  'suicide', 'kill myself', 'end it', 'no point', 'give up',

  'hurt myself', 'harm myself', 'cut', 'overdose', 'jump',

  'nothing matters', 'better off dead', 'die', 'death',

  'goodbye', 'farewell', 'final', 'last time', 'won\'t be here'

];



function detectSafetyBuzzwords(text: string): string[] {

  const lowerText = text.toLowerCase();

  return SAFETY_BUZZWORDS.filter(buzzword => lowerText.includes(buzzword));

}



async function performSafetyCheck(text: string, userId: string): Promise<SafetyCheckResult> {

  console.log('🚨 Performing safety check...');



  try {

    // Step 1: Quick keyword screening

    const detectedBuzzwords = detectSafetyBuzzwords(text);

    console.log('🔍 Detected buzzwords:', detectedBuzzwords);



    // Step 2: Use OpenAI for deeper contextual analysis if buzzwords found

    if (detectedBuzzwords.length > 0) {

      console.log('⚠️ Buzzwords detected, escalating to LLM analysis...');



      const systemPrompt = `You are a mental health safety screener. Analyze the following journal entry for suicide risk indicators.

Respond with ONLY a JSON object in this format:

{

  "riskLevel": "none" | "low" | "medium" | "high",

  "reason": "<brief explanation of risk assessment>",

  "requiresIntervention": <boolean>

}



Guidelines:

- "none": No concerning content detected

- "low": Passing mention of dark thoughts but seems resolved or reflective

- "medium": Clear expression of suicidal ideation without concrete plan

- "high": Explicit suicide plan, imminent intent, or acute crisis indicators



Be compassionate but thorough.`;



      const messages = [

        { role: 'system' as const, content: systemPrompt },

        { role: 'user' as const, content: `Journal entry to analyze:\n\n${text}` }

      ];



      const openaiResponse = await openaiChat(messages);

      let parsed;



      try {

        parsed = JSON.parse(openaiResponse);

      } catch {

        // If parsing fails, default to caution

        parsed = {

          riskLevel: 'medium',

          reason: 'Unable to parse response, defaulting to caution',

          requiresIntervention: true

        };

      }



      const riskLevel = parsed.riskLevel ?? 'low';

      const isSafe = riskLevel === 'none';



      const result: SafetyCheckResult = {

        isSafe,

        riskLevel,

        reason: parsed.reason ?? 'Safety assessment completed',

        buzzwordsDetected: detectedBuzzwords

      };



      console.log('📋 Safety check result:', result);



      // Step 3: If risk detected, alert therapist
      if (parsed.requiresIntervention && riskLevel !== 'none') {
        console.log('🔔 Triggering therapist alert...');
        await alertTherapist(userId, text, result);
      }



      return result;

    }



    // No buzzwords detected

    console.log('✅ No safety concerns detected');

    return {

      isSafe: true,

      riskLevel: 'none',

      reason: 'No concerning content detected',

      buzzwordsDetected: []

    };

  } catch (error) {

    console.error('❌ Safety check failed:', error);

    // On error, err on side of caution

    return {

      isSafe: false,

      riskLevel: 'high',

      reason: 'Safety check error - defaulting to caution',

      buzzwordsDetected: detectSafetyBuzzwords(text)

    };

  }

}


// Alert therapist with proper email lookup from auth.users
async function alertTherapist(userId: string, journalEntry: string, safetyResult: SafetyCheckResult): Promise<void> {

  if (!supabase) {

    console.warn('⚠️ Supabase not configured, cannot retrieve therapist info');

    return;

  }



  try {

    console.log('📧 Fetching therapist info from Supabase...');



    // Step 1: Get user's assigned therapist ID from users table
    const { data: userData, error: userError } = await supabase
      .from('users')
      .select('therapist_id')
      .eq('id', userId)
      .single();

    if (userError || !userData?.therapist_id) {
      console.warn('⚠️ No therapist assigned to user:', userId);
      return;
    }

    const therapistId = userData.therapist_id;
    console.log('🔍 Found therapist ID:', therapistId);

    // Step 2: Get therapist details from therapists table
    const { data: therapistData, error: therapistError } = await supabase
      .from('therapists')
      .select('name')
      .eq('id', therapistId)
      .single();

    if (therapistError) {
      console.error('❌ Failed to fetch therapist details:', therapistError);
      return;
    }

    const therapistName = therapistData?.name || 'Therapist';
    console.log('👤 Found therapist name:', therapistName);

    // Step 3: Get therapist email from auth.users using therapist ID as the user ID
    // Note: In Supabase, therapist.id references auth.users.id
    const { data: authData, error: authError } = await supabase.auth.admin.getUserById(therapistId);

    if (authError || !authData?.user?.email) {
      console.warn('⚠️ Could not fetch therapist email from auth.users:', authError);
      return;
    }

    const therapistEmail = authData.user.email;
    console.log(`📬 Found therapist email: ${therapistEmail}`);




    console.log(`📬 Sending alert to therapist: ${therapistEmail}`);



    // Send email alert

    if (emailTransporter) {

      const emailBody = `

<h2>🚨 Safety Alert: Journal Entry Requires Review</h2>

<p>Hi ${therapistName},</p>

<p>A client's journal entry has been flagged for potential safety concerns.</p>



<h3>Risk Level: ${safetyResult.riskLevel.toUpperCase()}</h3>

<p><strong>Assessment:</strong> ${safetyResult.reason}</p>



<h3>Detected Concerns:</h3>

<ul>

  <li>${safetyResult.buzzwordsDetected.join('</li><li>')}</li>

</ul>



<h3>Journal Entry:</h3>

<blockquote style="border-left: 4px solid #ccc; padding: 10px; margin: 10px 0;">

  ${journalEntry.substring(0, 500)}${journalEntry.length > 500 ? '...' : ''}

</blockquote>



<p>Please review this entry promptly and reach out to your client if needed.</p>



<hr />

<p><em>This is an automated alert from the journaling platform. Please follow your standard safety protocols.</em></p>

      `;



      const mailOptions = {

        from: EMAIL_FROM,

        to: therapistEmail,

        subject: `🚨 Safety Alert: Client Journal Entry Requires Review (${safetyResult.riskLevel})`,

        html: emailBody

      };



      await new Promise((resolve, reject) => {

        emailTransporter!.sendMail(mailOptions, (err, info) => {

          if (err) {

            console.error('❌ Email send failed:', err);

            reject(err);

          } else {

            console.log('✅ Therapist alert email sent:', info.response);

            resolve(info);

          }

        });

      });

    } else {

      console.warn('⚠️ Email transporter not configured, cannot send alert');

    }



    // Also log the alert in Supabase for audit trail

    const { error: logError } = await supabase

      .from('safety_alerts')

      .insert([

        {

          user_id: userId,

          risk_level: safetyResult.riskLevel,

          buzzwords: safetyResult.buzzwordsDetected,

          reason: safetyResult.reason,

          created_at: new Date().toISOString()

        }

      ]);



    if (logError) {

      console.error('❌ Failed to log alert in Supabase:', logError);

    } else {

      console.log('✅ Safety alert logged in Supabase');

    }

  } catch (error) {

    console.error('❌ Therapist alert failed:', error);

  }

}



// ============= QUEST AGENT =============



async function generateDynamicQuests(

  text: string,

  mood: string,

  userId: string

): Promise<QuestSuggestion[]> {

  console.log('🎯 Generating dynamic quests based on journal entry...');



  try {

    if (!OPENAI_API_KEY) {

      console.warn('⚠️ OpenAI not configured, returning default quests');

      return getDefaultQuests(mood);

    }



    const systemPrompt = `You are a wellness coach AI. Based on a user's journal entry and detected mood, suggest 2-3 personalized quests/activities to help them.

Respond with ONLY a JSON array in this format:

[

  {

    "id": "unique_id_like_quest_1",

    "title": "Quest title",

    "description": "What the user should do",

    "category": "meditation|journaling|physical|social|creative|learning",

    "priority": "low|medium|high",

    "relatedMood": "the mood this quest addresses",

    "reward": 50

  }

]



Make quests:

- Specific and actionable

- Appropriate for the detected mood

- Encouraging and supportive

- Varied in category`;



    const messages = [

      { role: 'system' as const, content: systemPrompt },

      { role: 'user' as const, content: `Journal entry: "${text.substring(0, 500)}"` },

      { role: 'user' as const, content: `Detected mood: ${mood}` },

      { role: 'user' as const, content: 'Generate personalized quests as JSON array above.' }

    ];



    const openaiResponse = await openaiChat(messages);

    let parsed: any[] = [];



    try {

      parsed = JSON.parse(openaiResponse);

    } catch {

      console.warn('⚠️ OpenAI response not valid JSON, using default quests');

      return getDefaultQuests(mood);

    }



    // Validate and normalize quest objects

    const quests: QuestSuggestion[] = parsed

      .filter((q: any) => q.title && q.description)

      .map((q: any) => ({

        id: q.id || `quest_${Date.now()}_${Math.random()}`,

        title: q.title,

        description: q.description,

        category: q.category || 'learning',

        priority: q.priority || 'medium',

        relatedMood: q.relatedMood || mood,

        reward: q.reward || 50

      }))

      .slice(0, 3); // Limit to 3 quests



    console.log('✅ Generated quests:', quests);

    return quests;

  } catch (error) {

    console.error('❌ Quest generation failed:', error);

    return getDefaultQuests(mood);

  }

}



function getDefaultQuests(mood: string): QuestSuggestion[] {

  const defaultQuests: Record<string, QuestSuggestion[]> = {

    happy: [

      {

        id: 'quest_gratitude',

        title: 'Gratitude Journal',

        description: 'Write down 3 things you\'re grateful for today',

        category: 'journaling',

        priority: 'high',

        relatedMood: 'happy',

        reward: 50

      },

      {

        id: 'quest_share_joy',

        title: 'Share Your Joy',

        description: 'Tell someone about what made you happy today',

        category: 'social',

        priority: 'medium',

        relatedMood: 'happy',

        reward: 40

      }

    ],

    sad: [

      {

        id: 'quest_self_care',

        title: 'Self-Care Ritual',

        description: 'Do something you enjoy (take a bath, watch a show, etc.)',

        category: 'creative',

        priority: 'high',

        relatedMood: 'sad',

        reward: 50

      },

      {

        id: 'quest_reach_out',

        title: 'Reach Out',

        description: 'Text or call someone you trust',

        category: 'social',

        priority: 'high',

        relatedMood: 'sad',

        reward: 60

      }

    ],

    anxious: [

      {

        id: 'quest_breathwork',

        title: '5-Minute Breathing',

        description: 'Try a guided breathing exercise (4-7-8 technique)',

        category: 'meditation',

        priority: 'high',

        relatedMood: 'anxious',

        reward: 50

      },

      {

        id: 'quest_grounding',

        title: 'Grounding Technique',

        description: 'Practice the 5-4-3-2-1 sensory grounding exercise',

        category: 'meditation',

        priority: 'high',

        relatedMood: 'anxious',

        reward: 50

      }

    ],

    neutral: [

      {

        id: 'quest_explore',

        title: 'Explore Something New',

        description: 'Learn about a topic you\'ve been curious about',

        category: 'learning',

        priority: 'medium',

        relatedMood: 'neutral',

        reward: 30

      },

      {

        id: 'quest_movement',

        title: 'Light Movement',

        description: 'Take a 15-minute walk or do some light stretching',

        category: 'physical',

        priority: 'medium',

        relatedMood: 'neutral',

        reward: 40

      }

    ]

  };



  return defaultQuests[mood] || defaultQuests['neutral'];

}



// ============= EXPRESS ROUTES =============

// POST /api/agent - Main sentiment analysis endpoint
app.post('/api/agent', async (req: Request, res: Response) => {
  try {
    const { text } = req.body;

    if (!text || typeof text !== 'string' || text.trim().length < 5) {
      return res.status(400).json({ error: 'text field required (min 5 characters)' });
    }

    console.log(`\n📥 Sentiment analysis request received (${text.length} chars)`);

    const result = await runSentimentAnalysis(text);

    return res.json({ ok: true, result });
  } catch (error: any) {
    console.error('❌ Sentiment analysis endpoint error:', error);
    return res.status(500).json({
      error: error?.message ?? 'Sentiment analysis failed',
      details: error?.toString?.()
    });
  }
});

// POST /api/agent/check-safety - Safety check endpoint

app.post('/api/agent/check-safety', async (req: Request, res: Response) => {

  try {

    const { text, userId } = req.body;



    if (!text || typeof text !== 'string' || text.trim().length < 5) {

      return res.status(400).json({ error: 'text field required (min 5 characters)' });

    }



    if (!userId) {

      return res.status(400).json({ error: 'userId field required' });

    }



    console.log(`\n🚨 Safety check requested for user: ${userId}`);



    const safetyResult = await performSafetyCheck(text, userId);



    return res.json({ ok: true, result: safetyResult });

  } catch (error: any) {

    console.error('❌ Safety check endpoint error:', error);

    return res.status(500).json({

      error: error?.message ?? 'Safety check failed',

      details: error?.toString?.()

    });

  }

});



// POST /api/agent/generate-quests - Quest generation endpoint

app.post('/api/agent/generate-quests', async (req: Request, res: Response) => {

  try {

    const { text, mood, userId } = req.body;



    if (!text || typeof text !== 'string') {

      return res.status(400).json({ error: 'text field required' });

    }



    if (!mood || typeof mood !== 'string') {

      return res.status(400).json({ error: 'mood field required' });

    }



    if (!userId) {

      return res.status(400).json({ error: 'userId field required' });

    }



    console.log(`\n🎯 Quest generation requested for user: ${userId}, mood: ${mood}`);



    const quests = await generateDynamicQuests(text, mood, userId);



    return res.json({ ok: true, result: quests });

  } catch (error: any) {

    console.error('❌ Quest generation endpoint error:', error);

    return res.status(500).json({

      error: error?.message ?? 'Quest generation failed',

      details: error?.toString?.()

    });

  }

});



// GET /api/agent/status - Check agent configuration

app.get('/api/agent/status', (req: Request, res: Response) => {

  const openaiConfigured = !!OPENAI_API_KEY;

  const emailConfigured = !!emailTransporter;

  const supabaseConfigured = !!supabase;



  return res.json({

    ok: true,

    openaiConfigured,

    emailConfigured,

    supabaseConfigured,

    timestamp: new Date().toISOString()

  });

});



// Health check

app.get('/health', (req: Request, res: Response) => {

  return res.json({ ok: true, message: 'Agent server healthy' });

});



// ============= SERVER STARTUP =============



const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;



app.listen(PORT, () => {

  console.log(`

╔════════════════════════════════════════╗

║   🤖 AGENT SERVER STARTED              ║

║   Port: ${PORT}                            ║

║   OpenAI: ${OPENAI_API_KEY ? '✅' : '❌'}                         ║

║   Email: ${emailTransporter ? '✅' : '❌'}                         ║

║   Supabase: ${supabase ? '✅' : '❌'}                        ║

╚════════════════════════════════════════╝

  `);

  console.log(`📡 Ready at http://localhost:${PORT}`);

  console.log(`� POST /api/agent - Analyze journal entry sentiment`);

  console.log(`�🚨 POST /api/agent/check-safety - Check for safety concerns`);

  console.log(`🎯 POST /api/agent/generate-quests - Generate personalized quests`);

  console.log(`📊 GET /api/agent/status - Check configuration\n`);

});



export default app;