// Server component — required for `output: 'export'` compatibility.
// Session IDs are not known at build time, so generateStaticParams returns an
// empty list; actual data fetching happens client-side via useParams().
export function generateStaticParams() {
  return []
}

import SessionPageClient from "./SessionPageClient"

export default function SessionRoutePage() {
  return <SessionPageClient />
}
