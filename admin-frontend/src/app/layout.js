import "./globals.css"

export const metadata = {
  title: "FPAI Admin",
  description: "Admin monitoring panel",
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
