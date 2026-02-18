// Server component — required for `output: 'export'` compatibility.
// Session IDs are not known at build time so generateStaticParams returns an
// empty list; the actual data fetch happens client-side via useParams().
export function generateStaticParams() {
  return []
}

export { default } from "./SessionPageClient"
