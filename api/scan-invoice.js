// Vercel serverless endpoint for Gemini invoice extraction.
// Set GEMINI_API_KEY in Vercel Project Settings > Environment Variables.
// This endpoint never switches to a paid provider or retries with another model.
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'AI scan is not configured. Add GEMINI_API_KEY in Vercel to enable it.' });
  }

  const body = req.body || {};
  const { mimeType, base64 } = body;
  const allowed = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  if (!allowed.has(mimeType) || typeof base64 !== 'string' || !base64.length) {
    return res.status(400).json({ error: 'Upload a PDF, JPG, PNG or WEBP invoice.' });
  }
  // Keep requests below Vercel's serverless request-body limit.
  if (base64.length > 4_100_000) {
    return res.status(413).json({ error: 'File is too large for AI scan. Keep it under 3 MB.' });
  }

  const prompt = `
Read this supplier purchase invoice carefully. Return ONLY valid JSON with this exact shape:
{
  "invoice": {
    "supplierName": "",
    "supplierAddress": "",
    "supplierGstin": "",
    "invoiceNumber": "",
    "invoiceDate": "",
    "amountPaid": null,
    "totalAmount": null
  },
  "items": [
    {
      "description": "",
      "hsn": "",
      "unit": "",
      "quantity": null,
      "unitRate": null,
      "discount": null,
      "taxableValue": null,
      "gstRate": null,
      "batchNumber": "",
      "expiryDate": ""
    }
  ],
  "warnings": []
}
Rules:
- Read the supplier's legal/business name separately from its postal address. Never put an address in supplierName.
- invoiceNumber must be the value explicitly labelled invoice no/number/bill no. Never use words such as "Dated", a date, GSTIN, phone number, or address as the invoice number.
- Use YYYY-MM-DD for dates only when the date is clear; otherwise use an empty string.
- Extract every visible product line. Do not treat totals, tax summaries, bank details, or addresses as products.
- Extract the final invoice grand total and the amount actually paid/received against this invoice separately. Use null if not explicitly printed; do not copy the grand total into amountPaid unless the invoice clearly says it was fully paid.
- Keep product description faithful to the invoice. Do not invent missing values. Use null for unknown numeric values and "" for unknown text.
- Extract discount as the printed line discount amount and taxableValue as the printed taxable line amount when shown. Use null when not shown.
- GST rate must be the printed rate. Do not assume 18%.
- Batch and expiry belong to the relevant item when visible.
- Include warnings for unclear, conflicting, cropped, or unreadable fields.
- Do not calculate or guess values that are not printed.
`;

  try {
    const model = 'gemini-3.5-flash-lite';
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: base64 } }
          ]
        }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
      })
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const status = upstream.status === 429 ? 429 : (upstream.status === 403 ? 403 : 502);
      const upstreamMessage = String(payload.error?.message || '').replace(/[\\r\\n]+/g, ' ').slice(0, 240);
      const message = upstream.status === 429
        ? 'Gemini free-tier limit reached (HTTP 429). Check AI Studio quota and retry. ' + upstreamMessage
        : upstream.status === 403 || upstream.status === 401
          ? 'Gemini API access denied (HTTP ' + upstream.status + '). Check API key validity, API restrictions and project access. ' + upstreamMessage
          : 'Gemini API error (HTTP ' + upstream.status + '). ' + upstreamMessage;
      return res.status(status).json({ error: message });
    }

    const text = (payload.candidates?.[0]?.content?.parts || [])
      .map(part => part.text || '').join('').trim();
    if (!text) return res.status(502).json({ error: 'Gemini returned no invoice data.' });

    let parsed;
    try {
      parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
    } catch {
      return res.status(502).json({ error: 'Gemini response was not valid invoice JSON.' });
    }

    const invoice = parsed.invoice || {};
    const items = Array.isArray(parsed.items) ? parsed.items.slice(0, 100) : [];
    return res.status(200).json({
      invoice: {
        supplierName: String(invoice.supplierName || ''),
        supplierAddress: String(invoice.supplierAddress || ''),
        supplierGstin: String(invoice.supplierGstin || ''),
        invoiceNumber: String(invoice.invoiceNumber || ''),
        invoiceDate: String(invoice.invoiceDate || ''),
        amountPaid: invoice.amountPaid == null || invoice.amountPaid === '' ? null : (Number.isFinite(Number(invoice.amountPaid)) ? Number(invoice.amountPaid) : null),
        totalAmount: invoice.totalAmount == null || invoice.totalAmount === '' ? null : (Number.isFinite(Number(invoice.totalAmount)) ? Number(invoice.totalAmount) : null)
      },
      items: items.map(item => ({
        description: String(item.description || ''),
        hsn: String(item.hsn || ''),
        unit: String(item.unit || ''),
        quantity: item.quantity == null || item.quantity === '' ? null : (Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : null),
        unitRate: item.unitRate == null || item.unitRate === '' ? null : (Number.isFinite(Number(item.unitRate)) ? Number(item.unitRate) : null),
        discount: item.discount == null || item.discount === '' ? 0 : (Number.isFinite(Number(item.discount)) ? Number(item.discount) : 0),
        taxableValue: item.taxableValue == null || item.taxableValue === '' ? null : (Number.isFinite(Number(item.taxableValue)) ? Number(item.taxableValue) : null),
        gstRate: item.gstRate == null || item.gstRate === '' ? null : (Number.isFinite(Number(item.gstRate)) ? Number(item.gstRate) : null),
        batchNumber: String(item.batchNumber || ''),
        expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(String(item.expiryDate || '')) ? item.expiryDate : ''
      })),
      warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String).slice(0, 20) : []
    });
  } catch (error) {
    return res.status(500).json({ error: 'Invoice scan service error: ' + String(error?.message || 'Unknown server error').slice(0, 240) });
  }
};
