# Engage frontend (Phase 9 Part 1)

Copy `.env.example` to `.env.local` and set the public Supabase URL, publishable key and backend base URL. Run `npm install` and `npm run dev` in `frontend`; run the backend separately. A staff Auth user needs an active backend `staff_profiles` row. No credentials or test user are included.

The overview is admin-only because analytics routes require an admin profile. Analytics uses mock scope, Asia/Kolkata and inclusive start/exclusive end dates. The glass background is generated locally with CSS. Manrope is bundled through Fontsource. The Stitch HTML and 21st.dev source in `docs/design/` informed the styling; their CDN scripts were not copied. The reference external image was not used because its license is unverified.

Part 2 and Part 3 routes are labelled placeholders. Search, notifications, campaign creation, inbox review, operations detail and worklist actions remain for those parts.
