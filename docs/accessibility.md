# Accessibility (WCAG 2.1 AA)
- Skip-to-content link + `<main id="main-content">` landmark in `AppShell.tsx`.
- Keyboard `:focus-visible` outline (`2px solid #1d4ed8`) and `prefers-reduced-motion: reduce` support in `globals.css`.
- Global **⌘K / Ctrl+K** Command Palette (`Escape` closes modals).
- `aria-label` on buttons, icon actions, charts (`role="img"`), and filter controls.
- Verified programmatically via **axe-core** inside Playwright against the live Next.js build.
