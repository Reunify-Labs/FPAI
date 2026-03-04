export const ONBOARDING_GOALS = [
  "curiosity",
  "personal_growth",
  "building_projects",
  "school_work",
  "career_work",
] as const

export type OnboardingGoal = (typeof ONBOARDING_GOALS)[number]

export const ONBOARDING_SOURCES = [
  "linkedin",
  "twitter",
  "reddit",
  "instagram",
  "tiktok",
  "search",
  "friends_family",
  "product_hunt",
  "others",
] as const

export type OnboardingSource = (typeof ONBOARDING_SOURCES)[number]

export const ONBOARDING_ROLES = [
  "student",
  "founder",
  "engineer",
  "mathematician",
  "scientist",
  "it_tech",
  "philosopher",
  "creative",
  "legal",
  "finance",
  "marketing",
] as const

export type OnboardingRole = (typeof ONBOARDING_ROLES)[number]

export const ONBOARDING_GOAL_LABELS: Record<OnboardingGoal, string> = {
  curiosity: "Curiosity",
  personal_growth: "Personal growth",
  building_projects: "Building projects",
  school_work: "School work",
  career_work: "Career work",
}

export const ONBOARDING_SOURCE_LABELS: Record<OnboardingSource, string> = {
  linkedin: "LinkedIn",
  twitter: "Twitter",
  reddit: "Reddit",
  instagram: "Instagram",
  tiktok: "TikTok",
  search: "Search",
  friends_family: "Friends/Family",
  product_hunt: "Product Hunt",
  others: "Others",
}

export const ONBOARDING_ROLE_LABELS: Record<OnboardingRole, string> = {
  student: "Student",
  founder: "Founder",
  engineer: "Engineer",
  mathematician: "Mathematician",
  scientist: "Scientist",
  it_tech: "IT/Tech",
  philosopher: "Philosopher",
  creative: "Creative",
  legal: "Legal",
  finance: "Finance",
  marketing: "Marketing",
}

export type OnboardingTutorialMediaType = "image" | "video"

export interface OnboardingTutorialSlide {
  id: string
  title: string
  description: string
  mediaType: OnboardingTutorialMediaType
  src: string
  alt: string
}

export const ONBOARDING_TUTORIAL_SLIDES: OnboardingTutorialSlide[] = [
  {
    id: "upload",
    title: "Upload, Paste, or Record",
    description: "Bring in your study material quickly. Upload files, paste content, or record notes.",
    mediaType: "image",
    src: "/onboarding/slide-1-upload.png",
    alt: "Tutorial placeholder showing upload flow",
  },
  {
    id: "chat",
    title: "Chat With AI",
    description: "Ask questions about your material and get guided explanations with interactive follow-ups.",
    mediaType: "image",
    src: "/onboarding/slide-2-chat.png",
    alt: "Tutorial placeholder showing chat flow",
  },
  {
    id: "organize",
    title: "Organize Your Sessions",
    description: "Keep related topics in sessions so you can return to your learning path anytime.",
    mediaType: "image",
    src: "/onboarding/slide-3-organize.png",
    alt: "Tutorial placeholder showing session organization",
  },
  {
    id: "deep-dive",
    title: "Dive Deeper With Blocks",
    description: "Use blocks to break big topics into structured explanations and drills.",
    mediaType: "image",
    src: "/onboarding/slide-4-deep-dive.png",
    alt: "Tutorial placeholder showing block deep-dive workflow",
  },
  {
    id: "voice",
    title: "Use Voice Mode",
    description: "Practice naturally by speaking your questions and getting fast responses.",
    mediaType: "image",
    src: "/onboarding/slide-5-voice.png",
    alt: "Tutorial placeholder showing voice mode",
  },
]
