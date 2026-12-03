# Product Vision

## Purpose
- Provide a simple church information hub for Biserica Baptista Betel - Cluj-Napoca.
- Help church members quickly access upcoming events, important announcements, and frequently used links.
- Make access friction low through QR codes and direct links that work well on mobile devices.

## Outcomes
- Primary user outcome: members can find relevant church information in a few taps.
- Primary organizational outcome: church communication becomes more consistent and easier to maintain across sites.
- Success indicators: members successfully access event details, announcements, and curated links without needing separate manual guidance.

## Scope Direction
- In scope:
  - upcoming events
  - important information and announcements
  - bookmarked or curated links
  - filtering content by church site
  - an option to view all church-wide content
  - series: ministries and recurring gatherings (e.g. Mom to Mom) that content is labelled with, each with a public page reached from the content itself (FR-116 – FR-129, ADR-029)
- Out of scope (for now — see `docs/product/roadmap.md`):
  - member accounts or any authentication on the public hub
  - standalone profile/audience-based pages (youth, family, etc.) — deferred indefinitely. The deferral applies to separate pages; audiences are revisited as stage 3 of Series, under the same constraint of no new destination users must discover (ADR-029)
  - in-app forms (external Google Forms links are used instead) and push notifications — Phase 3
  - public third-party API access (API key layer is pending)
- Constraints already known:
  - the church operates as a multi-site organization
  - most users will likely arrive from QR codes or direct links
  - the experience should support both filtered and all-content views
