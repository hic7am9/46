# Project memory

## Product intent & audience

- App imported from GitHub (`hic7am9/44`): apartment/short-stay booking management tool.
- Core features: calendar view, bookings management, reports, cleaning schedule page, "حساباتي" (my accounts) page.
- Backend: Supabase (schema/migrations in `supabase/`), frontend React + Vite.
- Three cloud functions deployed: calendar export, email invitations, calendar sync.
- Audience: property/booking managers; UI language is Arabic (RTL).
- User roles: owner (مالك), host (مضيف), worker (عامل) — hosts needed write access that was blocked.

## Brand personality & voice

- No explicit brand guidance; existing app styling preserved.

## Visual design & UX direction

- App uses a sidebar navigation (with bottom bar on mobile) and top bar with a quick account switcher.
- Accounts management is now a full page, placed as the first item in the sidebar (and first in mobile bottom bar), removed from Settings.
- Accounts page: "all accounts together" option, multi-select account list with per-account colored icons; selection persists across sessions and feeds combined data into all pages (apartments, bookings, reports).
- Uses lucide-react icons stored in a dedicated icon file.

## Decisions, constraints & rationale

- Git is blocked; project fetched via archive download and moved to workspace root.
- Root cause of "host can't edit": Supabase RLS policies blocked all writes from non-owners (regression from an earlier update). Fixed by updating RLS policies on apartments, bookings, locations, and archive tables so owner team members (host, worker) can add/edit data, scoped to owners they work with.
- Enabled edit buttons on the work schedule page for hosts.
- Verified via build/lint checks and applied DB policies.

## Open questions & assumptions

- Hosting/deployment target unknown; Supabase project appears live (policies applied directly).
- Auth/roles model not deeply audited beyond the RLS fixes made.
- User hinted the edit feature previously worked then stopped — watch for other regressions from earlier updates.