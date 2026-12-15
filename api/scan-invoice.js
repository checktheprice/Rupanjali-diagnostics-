// Vercel serverless endpoint for strict Indian GST invoice extraction with Gemini.
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'AI scan is not configured. Add GEMINI_API_KEY in Vercel.' });
  const body = req.body || {}, { mimeType, base64, extractedText } = body;
  const allowed = new Set(['application/pdf','image/jpeg','image/png','image/webp']);
  if (!allowed.has(mimeType) || typeof base64 !== 'string' || !base64.length) return res.status(400).json({error:'Upload a PDF, JPG, PNG or WEBP invoice.'});
  if (base64.length > 4_100_000) return res.status(413).json({error:'File is too large for AI scan. Keep it under 3 MB.'});
  const itemSchema={type:'OBJECT',properties:{
    description:{type:'STRING'},hsn_code:{type:'STRING'},unit:{type:'STRING'},
    quantity:{type:'NUMBER'},unit_rate:{type:'NUMBER'},discount_amount:{type:'NUMBER'},
    taxable_value:{type:'NUMBER'},gst_percent:{type:'NUMBER',enum:[0,5,12,18,28]},
    batch_number:{type:'STRING'},expiry_date:{type:'STRING'},line_total_incl_gst:{type:'NUMBER'}
  },required:['description','hsn_code','unit','quantity','unit_rate','discount_amount','taxable_value','gst_percent','batch_number','expiry_date','line_total_incl_gst']};
  const responseSchema={type:'OBJECT',properties:{
    supplier_name:{type:'STRING'},supplier_address:{type:'STRING'},supplier_gstin:{type:'STRING'},
    invoice_number:{type:'STRING'},invoice_date:{type:'STRING'},total_amount_paid:{type:'NUMBER'},
    items:{type:'ARRAY',items:itemSchema},warnings:{type:'ARRAY',items:{type:'STRING'}}
  },required:['supplier_name','supplier_address','supplier_gstin','invoice_number','invoice_date','total_amount_paid','items','warnings']};
  const prompt=`Extract this Indian GST supplier purchase invoice, especially medical, pharmaceutical and diagnostic consumables.
Return one JSON object matching the supplied schema exactly. Every string must be trimmed, single-line, and contain no literal backslash-n sequences. Use empty strings only when genuinely unreadable; use 0 for unknown numeric values and add a warning.
CRITICAL SELLER/BUYER RULE: supplier_name and supplier_address belong to the SELLER issuing the invoice, normally the company at the top above GSTIN/phone. Never return the buyer / Bill To / Ship To / customer (Rupanjali Diagnostic Enterprises) as supplier.
Extract the seller's 15-character Indian GSTIN. invoice_number must be the value labelled Invoice No/Number, not the date. Convert invoice_date to YYYY-MM-DD. total_amount_paid means the invoice grand total printed after tax and round-off (not a payment receipt amount).
Extract every actual goods line. Include description, HSN/SAC, unit (Kit/Box/Nos etc), quantity, unit rate, discount amount (0 if none), taxable value, GST percent, batch, expiry, and line total including GST.
Indian GST: if CGST and SGST are separately printed, add them (e.g. 6% + 6% = 12%). Use only 0,5,12,18,28. Do not mistake CGST 2.5% plus SGST 2.5% for 5% GST. Dates in DD-MMM-YY, DD-MM-YYYY or similar must be converted to YYYY-MM-DD.
For medical invoices, batch and expiry usually appear directly below the product row; attach them to that product. Ignore bank details, tax summary, declarations, addresses, totals and transport rows as products.
If a numeric value is omitted, derive it consistently from the other printed line values where possible; never fabricate. Add a warning if calculation/interpretation was required.
${typeof extractedText==='string'&&extractedText.trim()?'\nPDF embedded text layer (use as evidence; visually verify against the attached PDF):\n'+extractedText.slice(0,30000):''}`;
  try {
    const model='gemini-3.5-flash-lite';
    const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent?key='+encodeURIComponent(apiKey);
    const upstream=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      contents:[{role:'user',parts:[{text:prompt},{inlineData:{mimeType,data:base64}}]}],
      generationConfig:{responseMimeType:'application/json',responseSchema,temperature:0.1}
    })});
    const payload=await upstream.json().catch(()=>({}));
    if(!upstream.ok){const status=upstream.status===429?429:(upstream.status===403||upstream.status===401?403:502);const msg=String(payload.error?.message||'').replace(/[\r\n]+/g,' ').slice(0,240);return res.status(status).json({error:'Gemini API error (HTTP '+upstream.status+'). '+msg});}
    const raw=(payload.candidates?.[0]?.content?.parts||[]).map(p=>p.text||'').join('').trim();
    if(!raw)return res.status(502).json({error:'Gemini returned no invoice data.'});
    let data;try{data=JSON.parse(raw)}catch{return res.status(502).json({error:'Gemini returned invalid JSON despite JSON schema mode.'})}
    const clean=s=>String(s??'').replace(/\\\\n|[\r\n]+/g,' ').replace(/\s+/g,' ').trim();
    const n=v=>{const x=Number(v);return Number.isFinite(x)?x:0};
    const date=v=>{const s=clean(v);if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const m=s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3,9}|\d{1,2})[-/ ](\d{2,4})$/);if(!m)return '';const months={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};const mo=/^\d+$/.test(m[2])?Number(m[2]):months[m[2].slice(0,3).toLowerCase()],yr=Number(m[3])<100?2000+Number(m[3]):Number(m[3]);return mo>=1&&mo<=12?yr+'-'+String(mo).padStart(2,'0')+'-'+String(Number(m[1])).padStart(2,'0'):''};
    const items=(Array.isArray(data.items)?data.items:[]).slice(0,100).map(x=>{
      const qty=n(x.quantity),rate=n(x.unit_rate),discount=n(x.discount_amount),gst=[0,5,12,18,28].includes(n(x.gst_percent))?n(x.gst_percent):0;
      let taxable=n(x.taxable_value),line=n(x.line_total_incl_gst);
      if(!taxable&&line>0)taxable=line/(1+gst/100);
      if(!line&&taxable>0)line=taxable*(1+gst/100);
      let q=qty,r=rate;
      if(!q&&r>0)q=(taxable+discount)/r;
      if(!r&&q>0)r=(taxable+discount)/q;
      if(!taxable&&q>0&&r>=0)taxable=Math.max(0,q*r-discount);
      if(!line)line=taxable*(1+gst/100);
      return {description:clean(x.description),hsn:clean(x.hsn_code),unit:clean(x.unit),quantity:q,unitRate:r,discount,taxableValue:taxable,gstRate:gst,batchNumber:clean(x.batch_number),expiryDate:date(x.expiry_date),lineTotalInclGst:line};
    });
    const gstin=clean(data.supplier_gstin).toUpperCase();
    return res.status(200).json({invoice:{supplierName:clean(data.supplier_name),supplierAddress:clean(data.supplier_address),supplierGstin:/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(gstin)?gstin:'',invoiceNumber:clean(data.invoice_number),invoiceDate:date(data.invoice_date),amountPaid:0,totalAmount:n(data.total_amount_paid)},items,warnings:Array.isArray(data.warnings)?data.warnings.map(clean).filter(Boolean).slice(0,20):[]});
  } catch(error){return res.status(500).json({error:'Invoice scan service error: '+String(error?.message||'Unknown error').slice(0,240)});}
};
