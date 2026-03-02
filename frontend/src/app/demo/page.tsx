"use client"

import { useState, useRef, useEffect } from "react"
import { Send, Loader2, Image, Video, User, Bot, Sparkles, Play } from "lucide-react"
import { useAuth } from "@/context/AuthContext"

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "")

interface Message {
    id: string
    role: "user" | "assistant"
    content: string
    images?: Array<{ title: string; url: string; mime: string }>
    animation?: { video_url: string; topic: string }
    profileUpdate?: { updates: Record<string, { from: string; to: string }>; reason: string }
    isLoading?: boolean
}

interface UserProfile {
    user_role: string
    knowledge_level: string
    learning_goal: string
    learning_style: string
    chosen_vibe: string
    other_context: string
}

const DEFAULT_PROFILE: UserProfile = {
    user_role: "Software Engineer",
    knowledge_level: "Beginner",
    learning_goal: "Practical",
    learning_style: "Mixed (visual + textual)",
    chosen_vibe: "Friendly and encouraging",
    other_context: "None",
}

const DEMO_PROMPTS = [
    { icon: Image, text: "Show me images of the Northern Lights", category: "images" },
    { icon: Video, text: "Create an animation explaining Euler's Identity", category: "animation" },
    { icon: Sparkles, text: "I already know the basics of calculus, let's go deeper", category: "profile" },
    { icon: User, text: "Explain neural networks to me", category: "learning" },
]

export default function DemoPage() {
    const { user, loading, openLoginModal, getIdToken } = useAuth()
    const [messages, setMessages] = useState<Message[]>([])
    const [input, setInput] = useState("")
    const [isLoading, setIsLoading] = useState(false)
    const [sessionId, setSessionId] = useState<string | null>(null)
    const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE)
    const [showProfile, setShowProfile] = useState(false)
    const messagesEndRef = useRef<HTMLDivElement>(null)

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
    }

    useEffect(() => {
        scrollToBottom()
    }, [messages])

    const sendMessage = async (messageText?: string) => {
        if (loading || !user) {
            openLoginModal("Sign in to use the demo chat.")
            return
        }

        const text = messageText || input
        if (!text.trim() || isLoading) return

        const userMessage: Message = {
            id: Date.now().toString(),
            role: "user",
            content: text,
        }

        setMessages((prev) => [...prev, userMessage])
        setInput("")
        setIsLoading(true)

        // Add loading message
        const loadingId = (Date.now() + 1).toString()
        setMessages((prev) => [
            ...prev,
            { id: loadingId, role: "assistant", content: "", isLoading: true },
        ])

        try {
            if (!API_BASE) {
                throw new Error("Frontend API endpoint is not configured. Set NEXT_PUBLIC_API_URL.")
            }
            const token = await getIdToken()
            const endpoint = sessionId ? "/continue" : "/chat"
            const body = sessionId
                ? { session_id: sessionId, question: text }
                : { question: text, user_profile: profile }

            const response = await fetch(`${API_BASE}${endpoint}`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify(body),
            })

            const data = await response.json()

            if (data.success) {
                if (!sessionId && data.session_id) {
                    setSessionId(data.session_id)
                }

                // Update profile if returned
                if (data.user_profile) {
                    setProfile(data.user_profile)
                }

                // Parse the response
                const assistantMessage: Message = {
                    id: loadingId,
                    role: "assistant",
                    content: data.block?.content || "No response",
                }

                // Check for tool results in subblocks
                if (data.block?.subblocks) {
                    for (const subblock of data.block.subblocks) {
                        if (subblock.block_type === "tool_result") {
                            try {
                                const result = JSON.parse(subblock.content)

                                // Check for images
                                if (result.images) {
                                    assistantMessage.images = result.images
                                }

                                // Check for animation
                                if (result.video_url) {
                                    assistantMessage.animation = {
                                        video_url: result.video_url,
                                        topic: subblock.metadata?.arguments?.topic || "Math Animation",
                                    }
                                }

                                // Check for profile update
                                if (subblock.metadata?.tool_name === "update_learner_profile" && result.updates) {
                                    assistantMessage.profileUpdate = {
                                        updates: result.updates,
                                        reason: result.message,
                                    }
                                }
                            } catch {
                                // Ignore parse errors
                            }
                        }
                    }
                }

                setMessages((prev) =>
                    prev.map((m) => (m.id === loadingId ? assistantMessage : m))
                )
            } else {
                setMessages((prev) =>
                    prev.map((m) =>
                        m.id === loadingId
                            ? { ...m, content: `Error: ${data.error}`, isLoading: false }
                            : m
                    )
                )
            }
        } catch (error) {
            setMessages((prev) =>
                prev.map((m) =>
                    m.id === loadingId
                        ? { ...m, content: `Network error: ${error}`, isLoading: false }
                        : m
                )
            )
        } finally {
            setIsLoading(false)
        }
    }

    const resetSession = () => {
        setMessages([])
        setSessionId(null)
        setProfile(DEFAULT_PROFILE)
    }

    return (
        <div className="flex flex-col min-h-screen bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950 text-white">
            {/* Header */}
            <header className="sticky top-0 z-50 backdrop-blur-xl bg-black/30 border-b border-white/10">
                <div className="container mx-auto px-4 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
                            <Sparkles className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h1 className="text-xl font-bold">First Principle AI</h1>
                            <p className="text-xs text-gray-400">Interactive Demo</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => setShowProfile(!showProfile)}
                            className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors text-sm flex items-center gap-2"
                        >
                            <User className="w-4 h-4" />
                            Profile
                        </button>
                        <button
                            onClick={resetSession}
                            className="px-4 py-2 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-400 transition-colors text-sm"
                        >
                            Reset
                        </button>
                    </div>
                </div>
            </header>

            {/* Profile Panel */}
            {showProfile && (
                <div className="container mx-auto px-4 py-4">
                    <div className="bg-white/5 rounded-2xl p-6 border border-white/10">
                        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                            <User className="w-5 h-5 text-purple-400" />
                            Your Learning Profile
                        </h3>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                            <div>
                                <label className="text-gray-400 text-xs">Role</label>
                                <p className="font-medium">{profile.user_role}</p>
                            </div>
                            <div>
                                <label className="text-gray-400 text-xs">Knowledge Level</label>
                                <p className="font-medium">
                                    <span className={`px-2 py-1 rounded-full text-xs ${profile.knowledge_level === "Beginner" ? "bg-green-500/20 text-green-400" :
                                        profile.knowledge_level === "Intermediate" ? "bg-yellow-500/20 text-yellow-400" :
                                            "bg-purple-500/20 text-purple-400"
                                        }`}>
                                        {profile.knowledge_level}
                                    </span>
                                </p>
                            </div>
                            <div>
                                <label className="text-gray-400 text-xs">Learning Goal</label>
                                <p className="font-medium">{profile.learning_goal}</p>
                            </div>
                            <div>
                                <label className="text-gray-400 text-xs">Learning Style</label>
                                <p className="font-medium">{profile.learning_style}</p>
                            </div>
                            <div>
                                <label className="text-gray-400 text-xs">Tone/Vibe</label>
                                <p className="font-medium">{profile.chosen_vibe}</p>
                            </div>
                            <div>
                                <label className="text-gray-400 text-xs">Session ID</label>
                                <p className="font-mono text-xs text-gray-500">{sessionId || "Not started"}</p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Chat Area */}
            <main className="flex-1 container mx-auto px-4 py-6 overflow-hidden flex flex-col">
                {messages.length === 0 ? (
                    // Welcome Screen
                    <div className="flex-1 flex flex-col items-center justify-center text-center">
                        <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center mb-6">
                            <Sparkles className="w-10 h-10 text-white" />
                        </div>
                        <h2 className="text-3xl font-bold mb-2">Welcome to FP AI Demo</h2>
                        <p className="text-gray-400 mb-8 max-w-md">
                            Experience our personalized AI tutor with image search, math animations, and adaptive learning.
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 w-full max-w-2xl">
                            {DEMO_PROMPTS.map((prompt, i) => (
                                <button
                                    key={i}
                                    onClick={() => sendMessage(prompt.text)}
                                    className="flex items-center gap-3 p-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-purple-500/50 transition-all text-left group"
                                >
                                    <div className={`p-2 rounded-lg ${prompt.category === "images" ? "bg-blue-500/20 text-blue-400" :
                                        prompt.category === "animation" ? "bg-green-500/20 text-green-400" :
                                            prompt.category === "profile" ? "bg-purple-500/20 text-purple-400" :
                                                "bg-orange-500/20 text-orange-400"
                                        }`}>
                                        <prompt.icon className="w-5 h-5" />
                                    </div>
                                    <span className="text-sm group-hover:text-purple-300 transition-colors">{prompt.text}</span>
                                </button>
                            ))}
                        </div>

                        {/* Tools Info */}
                        <div className="mt-12 text-left w-full max-w-2xl">
                            <h3 className="text-lg font-semibold mb-4 text-gray-300">Available Tools</h3>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20">
                                    <Image className="w-6 h-6 text-blue-400 mb-2" />
                                    <h4 className="font-medium text-blue-300">Image Search</h4>
                                    <p className="text-xs text-gray-400 mt-1">Search Wikipedia for relevant images</p>
                                </div>
                                <div className="p-4 rounded-xl bg-green-500/10 border border-green-500/20">
                                    <Video className="w-6 h-6 text-green-400 mb-2" />
                                    <h4 className="font-medium text-green-300">Math Animation</h4>
                                    <p className="text-xs text-gray-400 mt-1">Generate Manim visualizations</p>
                                </div>
                                <div className="p-4 rounded-xl bg-purple-500/10 border border-purple-500/20">
                                    <User className="w-6 h-6 text-purple-400 mb-2" />
                                    <h4 className="font-medium text-purple-300">Adaptive Profile</h4>
                                    <p className="text-xs text-gray-400 mt-1">Auto-adjusts to your level</p>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : (
                    // Messages
                    <div className="flex-1 overflow-y-auto space-y-4 pb-4">
                        {messages.map((message) => (
                            <div
                                key={message.id}
                                className={`flex gap-3 ${message.role === "user" ? "justify-end" : "justify-start"}`}
                            >
                                {message.role === "assistant" && (
                                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center flex-shrink-0">
                                        <Bot className="w-4 h-4" />
                                    </div>
                                )}

                                <div className={`max-w-[80%] ${message.role === "user" ? "order-first" : ""}`}>
                                    <div
                                        className={`rounded-2xl p-4 ${message.role === "user"
                                            ? "bg-purple-600 text-white"
                                            : "bg-white/10 text-gray-100"
                                            }`}
                                    >
                                        {message.isLoading ? (
                                            <div className="flex items-center gap-2">
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                                <span className="text-gray-400">Thinking...</span>
                                            </div>
                                        ) : (
                                            <div className="whitespace-pre-wrap">{message.content}</div>
                                        )}
                                    </div>

                                    {/* Profile Update Badge */}
                                    {message.profileUpdate && (
                                        <div className="mt-2 p-3 rounded-xl bg-purple-500/20 border border-purple-500/30">
                                            <div className="flex items-center gap-2 text-purple-300 text-sm font-medium mb-1">
                                                <Sparkles className="w-4 h-4" />
                                                Profile Updated
                                            </div>
                                            <p className="text-xs text-gray-400">{message.profileUpdate.reason}</p>
                                            <div className="flex flex-wrap gap-2 mt-2">
                                                {Object.entries(message.profileUpdate.updates).map(([key, value]) => (
                                                    <span key={key} className="text-xs px-2 py-1 rounded bg-purple-500/30">
                                                        {key}: {value.from} → {value.to}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Images Grid */}
                                    {message.images && message.images.length > 0 && (
                                        <div className="mt-3 grid grid-cols-2 md:grid-cols-3 gap-2">
                                            {message.images.map((img, idx) => (
                                                <div key={idx} className="group relative overflow-hidden rounded-xl">
                                                    <img
                                                        src={img.url}
                                                        alt={img.title}
                                                        className="w-full h-32 object-cover transition-transform group-hover:scale-110"
                                                    />
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2">
                                                        <span className="text-xs text-white truncate">{img.title}</span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {/* Animation Player */}
                                    {message.animation && (
                                        <div className="mt-3 rounded-xl overflow-hidden bg-black border border-white/10">
                                            <div className="p-2 bg-green-500/20 flex items-center gap-2">
                                                <Video className="w-4 h-4 text-green-400" />
                                                <span className="text-sm text-green-300">{message.animation.topic}</span>
                                            </div>
                                            <video
                                                src={message.animation.video_url}
                                                controls
                                                className="w-full"
                                                poster=""
                                            >
                                                Your browser does not support the video tag.
                                            </video>
                                        </div>
                                    )}
                                </div>

                                {message.role === "user" && (
                                    <div className="w-8 h-8 rounded-lg bg-purple-600 flex items-center justify-center flex-shrink-0">
                                        <User className="w-4 h-4" />
                                    </div>
                                )}
                            </div>
                        ))}
                        <div ref={messagesEndRef} />
                    </div>
                )}
            </main>

            {/* Input Area */}
            <footer className="sticky bottom-0 backdrop-blur-xl bg-black/30 border-t border-white/10 p-4">
                <div className="container mx-auto max-w-3xl">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault()
                            sendMessage()
                        }}
                        className="flex gap-3"
                    >
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Ask me anything... (try asking for images or animations!)"
                            className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 transition-colors"
                            disabled={isLoading}
                        />
                        <button
                            type="submit"
                            disabled={isLoading || !input.trim()}
                            className="px-6 py-3 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white font-medium hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                        >
                            {isLoading ? (
                                <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                                <Send className="w-5 h-5" />
                            )}
                        </button>
                    </form>
                    <p className="text-xs text-gray-500 mt-2 text-center">
                        Try: &quot;Show me images of pandas&quot; • &quot;Animate the Pythagorean theorem&quot; • &quot;I&apos;m an expert, show me advanced content&quot;
                    </p>
                </div>
            </footer>
        </div>
    )
}
