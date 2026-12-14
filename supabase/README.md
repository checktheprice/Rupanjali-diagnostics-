# Supabase setup (owner-controlled)

This repository contains a starter database schema at `supabase/schema.sql`. It is a foundation, not a finished integration with the HTML prototype.

## Owner setup
1. The business owner creates a Supabase project using their own email and enables multi-factor authentication on that account.
2. In Supabase Dashboard → SQL Editor, run `supabase/schema.sql`.
3. In Authentication → Users, the owner creates their own sign-in account. Never share the password or OTP with the developer.
4. In SQL Editor, create the organization and owner membership using the commented bootstrap SQL at the bottom of the schema. Replace both UUID placeholders with the actual values from the dashboard.
5. Keep the project URL and publishable/anon key in the app's public configuration only. Never put the service-role key in HTML, JavaScript, GitHub, or a mobile device.
6. Configure scheduled database backups in the Supabase project and verify a restore procedure before storing business data.

## Before real billing
- Integrate Supabase Auth and replace browser-only localStorage persistence.
- Enforce organization membership in every query; test access with two unrelated accounts.
- Implement invoice numbering, GST/IGST rules and rounding with an accountant's review.
- Add transactional invoice + stock movement writes and prevent duplicate submissions.
- Add supplier document storage with private buckets and access policies.
- Test PDF, thermal/A4/A5 printing, OCR review, backup and restore on Android and desktop.

## Current limitation
The current HTML app is still a local browser prototype. Merely running this SQL does not connect the app to the database and does not enable cloud login, sync or backups. Do not enter real customer, patient, supplier or financial data until the integration and security tests are complete.
