# DermaAI Design System (`MASTER.md`)

## 1. Visual Direction & Simplicity Principles
- **Primary Style:** Clinical Glassmorphism (frosted translucent surfaces over subtle organic 3D ambient light) — calm, trustworthy, and effortless for patients of all ages.
- **Color Tokens:**
  - Canvas: `#f5f9f8` (light medical mist) / `#071314` (login 3D stage backdrop)
  - Primary Accent: `#0f766e` (Clinical Teal) & `#14b8a6` (Highlight)
  - Risk Tiers:
    - High Risk: `#dc2626` / `#fef2f2` (`#991b1b` ink)
    - Moderate / Uncertain: `#d97706` / `#fffbeb` (`#92400e` ink)
    - Low Risk: `#0f766e` / `#ecfdf5` (`#115e59` ink)
  - Radii: `12px` (controls), `20px` (cards), `28px` (hero/auth glass)
  - Typography: System geometric sans (`Plus Jakarta Sans` / `Segoe UI` fallback), >= 16px body, high WCAG AA/AAA contrast (`>= 4.5:1`).

## 2. Motion Specification
- **Personality:** Silky & reassuring (`cubic-bezier(0.23, 1, 0.32, 1)`).
- **Three.js Backdrop:** Gentle breathing organic dermal particle-wave mesh (`0.18` rad/s max), auto-pauses under `prefers-reduced-motion` or WebGL unavailability.
- **GSAP Choreography:** Staggered hero entrance (`0.55s`, `0.06s` stagger), smooth swipe-out left drawer slide (`0.32s`).
- **Motion (`motion/react`):** Spring page transitions (`stiffness: 260, damping: 28`), interactive card lift (`hover` on pointer devices only), 5-beat scan feedback.
- **Lottie:** Lightweight bundled JSON animations (scan ring pulse, success check, empty vault state).

## 3. Simplicity & Safety Guardrails
- No mandatory GPS/location gate before scanning.
- 3-dot top-left trigger + left-edge touch swipe opens the navigation drawer cleanly.
- Every Firestore document is strictly scoped to `users/{uid}` and validated by `firestore.rules`.
