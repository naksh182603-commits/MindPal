import React, { useState } from 'react';import { motion } from 'motion/react';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Card } from './ui/card';
import { 
    SentimentResult, 
    AnalyzedMood, 
    analyzeSentiment, 
    getMoodExplanation
} from "../utils/sentimentAnalysis";
import { getMoodEmoji, getMoodColor } from "../utils/moodAnalytics";

// ============= TYPES =============
interface JournalEntry {
    mood: string;
    confidence: number;
    fineEmotions: Array<{ label: string; score: number }>;
    sarcastic?: boolean;
    sarcasticConfidence?: number;
    content: string;
    date: string | Date;
    aiAnalysis?: string;
}

interface JournalScreenProps {
    onJournalSubmit: (entry: JournalEntry) => void;
    onBack: () => void;
    petName: string;
    userId?: string;
}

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

// ============= MOOD EMOJI MAPPING =============
const moodEmojis: Record<AnalyzedMood, string> = {
    happy: '😊',
    excited: '🤩',
    energetic: '⚡',
    content: '😌',
    calm: '🧘',
    sad: '😢',
    anxious: '😰',
    angry: '😠',
    irritated: '😤',
    frustrated: '😩',
    neutral: '😐'
};

// ============= CRISIS RESOURCES =============
const CRISIS_RESOURCES = {
    US: {
        name: 'National Suicide Prevention Lifeline',
        number: '988',
        website: 'https://suicidepreventionlifeline.org',
        text: 'Text HOME to 741741'
    },
    INDIA: {
        name: 'AASRA',
        number: '+91-22-27546669',
        website: 'https://www.aasra.info'
    },
    UK: {
        name: 'Samaritans',
        number: '116 123',
        website: 'https://www.samaritans.org.uk'
    }
};

// ============= COMPONENT =============
export function JournalScreen({ onJournalSubmit, onBack, petName, userId = 'anonymous' }: JournalScreenProps) {
    const [journalText, setJournalText] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [detectedMood, setDetectedMood] = useState<AnalyzedMood | null>(null);
    const [moodExplanation, setMoodExplanation] = useState<string>('');
    const [error, setError] = useState<string | undefined>(undefined);
    const [showSafetyAlert, setShowSafetyAlert] = useState(false);
    const [safetyResult, setSafetyResult] = useState<SafetyCheckResult | null>(null);
    const [generatedQuests, setGeneratedQuests] = useState<QuestSuggestion[]>([]);
    const [showQuests, setShowQuests] = useState(false);

    // helper: call server-side agent endpoint
    async function callAgentEndpoint(text: string) {
        const agentUrl = 'http://localhost:4000/api/agent';
        const resp = await fetch(agentUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        });

        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            const msg = data?.error ?? `Agent error ${resp.status}`;
            throw new Error(msg);
        }

        return data?.result ?? data;
    }

    // helper: call safety check endpoint
    async function callSafetyCheckEndpoint(text: string) {
        const agentUrl = 'http://localhost:4000/api/agent';
        const safetyUrl = agentUrl.replace('/api/agent', '/api/agent/check-safety');
        
        const resp = await fetch(safetyUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, userId })
        });

        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            console.warn('Safety check failed:', data?.error);
            return null;
        }

        return data?.result ?? null;
    }

    // helper: call quest generation endpoint
    async function callQuestGenerationEndpoint(text: string, mood: string) {
        const agentUrl = 'http://localhost:4000/api/agent';
        const questUrl = agentUrl.replace('/api/agent', '/api/agent/generate-quests');
        
        const resp = await fetch(questUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, mood, userId })
        });

        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
            console.warn('Quest generation failed:', data?.error);
            return [];
        }

        return data?.result ?? [];
    }

    // Analyze mood from text using synchronous keyword fallback
    const analyzeMoodFromText = (text: string) => {
        if (text.trim().length < 10) {
            setDetectedMood(null);
            setMoodExplanation('');
            return;
        }

        const mood = analyzeSentiment(text);
        const explanation = getMoodExplanation(text, mood);
        
        setDetectedMood(mood);
        setMoodExplanation(explanation);
    };

    // Handle text input and update mood in real-time
    const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const text = e.target.value;
        setJournalText(text);
        analyzeMoodFromText(text);
    };

    // Main submit handler with full agent pipeline
    const handleSubmit = async () => {
        if (!journalText.trim()) return;

        setIsSubmitting(true);
        setError(undefined);
        setShowSafetyAlert(false);
        setSafetyResult(null);
        setGeneratedQuests([]);
        setShowQuests(false);
        
        try {
            // optimistic quick feedback using sync analyzer
            const quickMood: AnalyzedMood = analyzeSentiment(journalText);

            // Step 1: Call main sentiment analysis agent
            console.log('📥 Calling sentiment analysis agent...');
            const agentResult = await callAgentEndpoint(journalText);

            // normalize agent result
            const sentimentResult: SentimentResult = {
                mood: (agentResult?.mood ?? String(quickMood)) as string,
                confidence: typeof agentResult?.confidence === 'number' ? agentResult.confidence : 0.5,
                fineEmotions: Array.isArray(agentResult?.fineEmotions) 
                    ? agentResult.fineEmotions 
                    : [{ label: agentResult?.mood ?? quickMood, score: 0.5 }],
                sarcastic: typeof agentResult?.sarcastic === 'boolean' ? agentResult.sarcastic : false,
                sarcasticConfidence: typeof agentResult?.sarcasticConfidence === 'number' 
                    ? agentResult.sarcasticConfidence 
                    : undefined
            };

            // Step 2: Safety check (run in background, don't block)
            console.log('🚨 Running safety check...');
            const safety = await callSafetyCheckEndpoint(journalText);
            
            if (safety && !safety.isSafe && safety.riskLevel !== 'none') {
                setSafetyResult(safety);
                setShowSafetyAlert(true);
                console.warn('⚠️ Safety concerns detected:', safety.riskLevel);
            }

            // Step 3: Generate quests based on mood
            console.log('🎯 Generating personalized quests...');
            const quests = await callQuestGenerationEndpoint(journalText, sentimentResult.mood);
            if (quests && quests.length > 0) {
                setGeneratedQuests(quests);
                setShowQuests(true);
            }

            // Step 4: Create and submit journal entry
            const entry: JournalEntry = {
                ...sentimentResult,
                content: journalText.trim(),
                date: new Date(),
                aiAnalysis: getMoodExplanation(journalText, sentimentResult.mood as AnalyzedMood)
            };
            
            onJournalSubmit(entry);
            
            // Reset form
            setJournalText('');
            setDetectedMood(null);
            setMoodExplanation('');

        } catch (err: any) {
            console.error("Journal submission failed:", err);
            setError(err?.message ?? 'Failed to submit journal entry');

            // Fallback submission
            const fallbackMood = analyzeSentiment(journalText);
            const fallbackEntry: JournalEntry = {
                mood: fallbackMood,
                confidence: 0.5,
                fineEmotions: [{ label: fallbackMood, score: 0.5 }],
                content: journalText.trim(),
                date: new Date(),
                sarcastic: false,
                aiAnalysis: "Detailed analysis unavailable. Using fallback mood detection."
            };
            
            onJournalSubmit(fallbackEntry);

        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-pink-100 via-purple-50 to-indigo-100 p-6">
            <div className="max-w-2xl mx-auto">
                {/* Header */}
                <motion.div
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-center justify-between mb-8"
                >
                    <Button 
                        onClick={onBack}
                        variant="ghost" 
                        className="rounded-full bg-white/50 backdrop-blur-sm hover:bg-white/70"
                    >
                        ← Back
                    </Button>
                    <h1 className="text-2xl bg-gradient-to-r from-pink-600 to-purple-600 bg-clip-text text-transparent">
                        Daily Journal
                    </h1>
                    <div className="w-16" />
                </motion.div>

                {/* Error Message */}
                {error && (
                    <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mb-4 p-4 bg-red-100 border border-red-300 rounded-xl text-red-700 text-sm"
                    >
                        ⚠️ {error}
                    </motion.div>
                )}

                {/* Safety Alert */}
                {showSafetyAlert && safetyResult && !safetyResult.isSafe && (
                    <motion.div
                        initial={{ opacity: 0, y: -20 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mb-4 p-6 bg-red-50 border-2 border-red-400 rounded-xl"
                    >
                        <div className="flex items-start space-x-4">
                            <div className="text-3xl">🚨</div>
                            <div className="flex-1">
                                <h3 className="text-lg font-bold text-red-800 mb-2">
                                    We Care About Your Well-being
                                </h3>
                                <p className="text-red-700 mb-4">
                                    {safetyResult.reason}
                                </p>
                                
                                {safetyResult.riskLevel !== 'none' && (
                                    <div className="bg-white rounded-lg p-4 mb-4 border-l-4 border-red-500">
                                        <p className="font-semibold text-gray-800 mb-3">
                                            🆘 If you're in crisis, please reach out:
                                        </p>
                                        <div className="space-y-2 text-sm">
                                            <p>
                                                <strong>🇮🇳 India:</strong> {CRISIS_RESOURCES.INDIA.name} - {CRISIS_RESOURCES.INDIA.number}
                                            </p>
                                            <p>
                                                <strong>🇺🇸 USA:</strong> {CRISIS_RESOURCES.US.name} - {CRISIS_RESOURCES.US.number}
                                            </p>
                                            <p>
                                                <strong>🇬🇧 UK:</strong> {CRISIS_RESOURCES.UK.name} - {CRISIS_RESOURCES.UK.number}
                                            </p>
                                        </div>
                                    </div>
                                )}

                                <p className="text-xs text-gray-600 italic">
                                    Your therapist has been notified and will reach out shortly. You're not alone. 💙
                                </p>
                            </div>
                        </div>
                    </motion.div>
                )}

                {/* AI Mood Detection */}
                {detectedMood && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.2 }}
                    >
                        <Card className="p-6 mb-6 bg-gradient-to-r from-purple-100 to-pink-100 backdrop-blur-sm border-0 shadow-lg rounded-3xl">
                            <div className="text-center">
                                <h3 className="text-lg mb-3">🤖 AI Mood Detection</h3>
                                
                                <div className="flex items-center justify-center space-x-3 mb-3">
                                    <motion.div
                                        key={detectedMood}
                                        initial={{ scale: 0.8, rotate: -10 }}
                                        animate={{ scale: 1, rotate: 0 }}
                                        transition={{ type: "spring", stiffness: 300 }}
                                        className="text-4xl"
                                    >
                                        {moodEmojis[detectedMood]}
                                    </motion.div>
                                    <div className="text-left">
                                        <p className="font-medium capitalize text-gray-800">{detectedMood}</p>
                                        <p className="text-sm text-gray-600">Detected from your writing</p>
                                    </div>
                                </div>
                                
                                <p className="text-sm text-gray-700 bg-white/50 rounded-xl p-3">
                                    {moodExplanation}
                                </p>
                            </div>
                        </Card>
                    </motion.div>
                )}

                {/* Journal Entry Card */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.4 }}
                >
                    <Card className="p-6 bg-white/70 backdrop-blur-sm border-0 shadow-lg rounded-3xl">
                        <h3 className="text-lg mb-4">What's on your mind?</h3>
                        
                        <Textarea
                            value={journalText}
                            onChange={handleTextChange}
                            placeholder="Write about your day, feelings, thoughts, or anything that comes to mind... I'll analyze your mood and generate personalized quests! ✨"
                            className="min-h-[200px] border-0 bg-white/50 rounded-2xl resize-none focus:ring-2 focus:ring-purple-300 transition-all"
                        />
                        
                        <div className="flex justify-between items-center mt-4">
                            <p className="text-sm text-gray-500">
                                {journalText.length} characters
                            </p>
                            
                            <Button
                                onClick={handleSubmit}
                                disabled={!journalText.trim() || isSubmitting}
                                className="bg-gradient-to-r from-pink-500 to-purple-500 hover:from-pink-600 hover:to-purple-600 text-white rounded-full px-6 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isSubmitting ? (
                                    <div className="flex items-center space-x-2">
                                        <motion.div
                                            animate={{ rotate: 360 }}
                                            transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                                        >
                                            🤖
                                        </motion.div>
                                        <span>Analyzing...</span>
                                    </div>
                                ) : (
                                    'Save Entry ✨'
                                )}
                            </Button>
                        </div>
                    </Card>
                </motion.div>

                {/* Generated Quests */}
                {showQuests && generatedQuests.length > 0 && (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.6 }}
                        className="mt-6"
                    >
                        <Card className="p-6 bg-gradient-to-r from-blue-50 to-indigo-50 backdrop-blur-sm border-0 shadow-lg rounded-3xl">
                            <h3 className="text-lg font-semibold mb-4 flex items-center">
                                🎯 Your Personalized Quests
                            </h3>
                            
                            <div className="space-y-3">
                                {generatedQuests.map((quest, idx) => (
                                    <motion.div
                                        key={quest.id}
                                        initial={{ opacity: 0, x: -10 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: idx * 0.1 }}
                                        className="p-4 bg-white rounded-xl hover:shadow-md transition-shadow"
                                    >
                                        <div className="flex items-start justify-between">
                                            <div className="flex-1">
                                                <p className="font-semibold text-gray-800">{quest.title}</p>
                                                <p className="text-sm text-gray-600 mt-1">{quest.description}</p>
                                                <div className="flex items-center space-x-3 mt-2">
                                                    <span className="text-xs bg-purple-100 text-purple-700 px-2 py-1 rounded-full">
                                                        {quest.category}
                                                    </span>
                                                    <span className="text-xs bg-amber-100 text-amber-700 px-2 py-1 rounded-full">
                                                        +{quest.reward} XP
                                                    </span>
                                                </div>
                                            </div>
                                            <Button
                                                className="ml-4 bg-gradient-to-r from-indigo-500 to-blue-500 hover:from-indigo-600 hover:to-blue-600 text-white rounded-full px-4 text-sm"
                                                onClick={() => {
                                                    console.log('Quest accepted:', quest.id);
                                                    // Save quest to user profile / Supabase
                                                }}
                                            >
                                                Accept ✓
                                            </Button>
                                        </div>
                                    </motion.div>
                                ))}
                            </div>
                        </Card>
                    </motion.div>
                )}

                {/* Encouraging message */}
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.8 }}
                    className="text-center mt-6"
                >
                    <p className="text-sm text-gray-600">
                        {petName} is learning about your emotions through AI analysis 🧠💕
                    </p>
                    {journalText.length > 0 && journalText.length < 10 && (
                        <p className="text-xs text-gray-500 mt-2">
                            Write a bit more for mood detection to work ✍️
                        </p>
                    )}
                </motion.div>
            </div>
        </div>
    );
}