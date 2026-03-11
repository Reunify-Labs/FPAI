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
  friends_family: "Friends / Family",
  product_hunt: "Product Hunt",
  others: "Others",
}

export const ONBOARDING_ROLE_LABELS: Record<OnboardingRole, string> = {
  student: "Student",
  founder: "Founder",
  engineer: "Engineer",
  mathematician: "Mathematician",
  scientist: "Scientist",
  it_tech: "IT / Tech",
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
    id: "explore",
    title: "Ask anything, learn everything",
    description: "Type a question and get a structured, first-principles explanation — complete with visuals, quizzes, and code.",
    mediaType: "video",
    src: "/onboarding/tutorial-1.mp4",
    alt: "Onboarding tutorial video for asking questions and receiving structured explanations",
  },
  {
    id: "dive-deeper",
    title: "Dive deeper into any concept",
    description: "Highlight any text and click Dive Deeper to create a sub-block that breaks down that concept further.",
    mediaType: "image",
    src: "/onboarding/slide-4-deep-dive.png",
    alt: "Highlighting text and creating a sub-block",
  },
  {
    id: "personalize",
    title: "It learns how you learn",
    description: "The more you use it, the better it adapts — your pace, your level, your interests. Every session is uniquely yours.",
    mediaType: "image",
    src: "/onboarding/slide-3-organize.png",
    alt: "Personalized learning adapting to the user",
  },
]
