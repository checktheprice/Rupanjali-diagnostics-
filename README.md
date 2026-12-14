# Rupanjali Diagnostic Enterprises

Billing and inventory software project.

The current HTML prototype is not production-ready: it uses browser-local storage and does not yet include secure owner login, cloud sync, or automatic cloud backup. Do not store real customer or supplier data in this public repository.

Production handover requires owner-controlled authentication, secure cloud database and backups, validated GST calculations (including IGST), inventory audit history, and testing of invoices, OCR, and print layouts.


## AI invoice scanning (free-first)

The supplier-bill scanner now tries the Gemini API through the server-side `/api/scan-invoice` endpoint, then falls back to the existing in-browser Tesseract OCR if AI is unavailable. The endpoint does not call a paid alternative or silently switch providers.

### Enable Gemini
1. In Google AI Studio, create an API key for a project with Gemini API access.
2. In Vercel, open this project's Settings → Environment Variables.
3. Add `GEMINI_API_KEY` with the key value, for the Production and Preview environments you use.
4. Redeploy the project.
5. Optionally set `GEMINI_MODEL` to a model available to your Google project. The default is `gemini-2.5-flash`.

Free-tier availability and quotas are controlled by Google and can change. A quota error returns to the existing local OCR path; there is no automatic paid fallback. Do not put the API key in browser code or commit it to this repository.

### Review and safety
AI output is a draft, not verified accounting data. Check supplier name/address, GSTIN, invoice number/date, item descriptions, HSN, units, quantities, rates, GST, batch and expiry against the original invoice. Match each item to an existing stock product and confirm before posting. The current browser-local database is still a prototype; do not use it as the only copy of real business records.
