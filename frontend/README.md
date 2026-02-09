# First Principle AI (FPAI) Frontend

## Overview
This is the frontend codebase for **First Principle AI**, an ed-tech platform designed to explain concepts from first principles using a unique block interface.

## Tech Stack
- **Framework**: [Next.js](https://nextjs.org/)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **Animation**: Framer Motion
- **Icons**: Lucide React
- **Deployment**: AWS

## Project Structure
- `src/app`: App Router pages.
- `src/components`: Reusable UI components.
  - `landing`: Specific components for the landing page.
  - `ui`: Generic UI components (buttons, inputs, etc.).
  - `layout`: Global layout components (Navbar, Footer).
- `public`: Static assets.

## Getting Started

### Prerequisites
- Node.js (Latest LTS recommended)
- npm

### Installation
```bash
npm install
```

### Development
To run the development server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

### Formatting & Linting
```bash
npm run lint
```

## Deployment
This project is connected to AWS. Pushing to the `main` branch (or configured branch) will trigger an automatic deployment.
Ensure all strict TypeScript checks pass and the build succeeds locally before pushing.

```bash
npm run build
```

## Key Guidelines (Internal)
- **Performance**: Minimize bundle size, optimize images (use `next/image`), and ensure fast LCP/FCP.
- **Design**: Stick to the premium, dark-mode, glassmorphism aesthetic defined in the design system.
- **Security**: Sanitize inputs, avoid exposing secrets in frontend code.

## Resources
- **Design**: [Figma Link] (Ask Justin for access)
- **Docs**: Internal documentation is located in `.ai_context/`.

## Contact
- **Founder**: Justin Liao, Thomas Suen, Manish Ram
