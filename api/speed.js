// POST /api/speed { url } -> Google PageSpeed Insights (mobile) performance score. Optional env PSI_KEY.
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', 'content-type,x-key'); res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (process.env.AUDIT_KEY && req.headers['x-key'] !== process.env.AUDIT_KEY) return res.status(401).json({ ok: false, error: 'Wrong access code' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  let u = String((b && b.url) || '').trim(); if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) throw 0; } catch (e) { return res.status(400).json({ ok: false, error: 'bad url' }); }
  const api = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed?strategy=mobile&category=performance&url=' + encodeURIComponent(u) + (process.env.PSI_KEY ? '&key=' + process.env.PSI_KEY : '');
  try {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 50000);
    const r = await fetch(api, { signal: c.signal }); clearTimeout(t);
    const j = await r.json();
    if (!r.ok) { const m = (j.error && j.error.message) || ('HTTP ' + r.status); return res.status(200).json({ ok: false, error: r.status === 429 ? 'Google speed limit lag gayi. PSI_KEY set karo ya thodi der baad try karo.' : m.slice(0, 120) }); }
    const lh = j.lighthouseResult || {}; const perf = lh.categories && lh.categories.performance && lh.categories.performance.score;
    if (perf == null) return res.status(200).json({ ok: false, error: 'Speed score nahi mila' });
    const au = lh.audits || {};
    return res.status(200).json({ ok: true, perf: Math.round(perf * 100), lcp: au['largest-contentful-paint'] && au['largest-contentful-paint'].displayValue, fcp: au['first-contentful-paint'] && au['first-contentful-paint'].displayValue });
  } catch (e) { return res.status(200).json({ ok: false, error: e.name === 'AbortError' ? 'Speed test timeout' : String(e.message || e).slice(0, 80) }); }
};
