# Google sign-in setup for Rupanjali

This guide configures Google OAuth so the business owner can sign in with the same Google account on Android and desktop. The same Supabase project is used on both devices, so records can sync once the app integration is completed.

## Important distinction

Signing in to Supabase with Google does not automatically enable Google sign-in for the billing app. The Google provider must be configured in Supabase Authentication, and the app must be integrated with Supabase Auth.

## Owner-controlled setup

1. The owner creates and controls the Supabase project. Enable MFA on the Supabase account.
2. In the Supabase Dashboard, open Authentication → Sign In / Providers → Google and enable Google.
3. Follow Supabase's current Google-provider instructions to create an OAuth client in the owner's Google Cloud project.
4. Add the OAuth client ID and client secret to the Supabase Google provider configuration. These secrets belong only in the Supabase dashboard; never commit them to GitHub or place them in browser code.
5. Copy the Supabase callback URL shown in the provider setup and add it to the Google OAuth client's authorized redirect URIs exactly as shown.
6. Configure the billing app's allowed redirect URLs in Supabase Authentication URL Configuration for the final production website and local development URL, as applicable.
7. Save the provider settings and test sign-in with the owner's Google account on both Android and desktop.

## Owner-only administrator access

Google authentication proves which Google account signed in; it does not by itself make that account the business administrator. The owner account must be explicitly assigned the owner membership for the Rupanjali organization. Staff accounts must receive only the staff role. Database Row Level Security policies must enforce these roles on every data operation.

Do not automatically grant owner access to every Google account, and do not rely on hiding admin buttons in the browser as security.

## Secrets and privacy

- Never ask the owner to send a Google password, OTP, OAuth client secret, Supabase service-role key, or recovery code.
- The Supabase project URL and publishable/anon key may be used by the client app after the database policies are correctly configured.
- Keep customer, supplier, invoice, and stock data private. Use private storage buckets and access policies for uploaded supplier bills.
- Test with the owner account and a separate staff/test account before entering real business records.

## Current project status

This document is setup guidance only. The existing HTML prototype is not yet connected to Supabase Auth or the cloud database. Google sign-in, cross-device synchronization, cloud backups, and production access controls are not active until the application integration and testing are completed.
