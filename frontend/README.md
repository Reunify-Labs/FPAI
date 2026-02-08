# FPAI

A Vite + React frontend prototype for First Principle AI.

## Requirements

- Node.js 18+
- npm 9+

## Scripts

- `npm run dev`: start the local dev server
- `npm run lint`: run ESLint checks
- `npm run build`: create a production build in `dist/`
- `npm run preview`: preview the production build locally

## Project Structure

- `index.html`: app HTML shell
- `src/main.jsx`: React entry point
- `src/App.jsx`: primary page component
- `src/index.css`: global base styles
- `src/App.css`: page and section styling
- `vite.config.js`: Vite configuration

## Notes

- Build artifacts are ignored via `.gitignore`.
- Accessibility baselines are enforced through ESLint (`jsx-a11y`).
