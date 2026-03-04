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
