// Vercel serverless function: POST /api/osm  { cc, loc, tags:["amenity=dentist",...] }
// Looks up an area (Nominatim) and lists named businesses (Overpass) server-side.
const UA = 'GlobalLeadDesk/1.0 (personal lead research tool)';
const EP = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
async function tf(url, opt, ms) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, Object.assign({ signal: c.signal }, opt)); } finally { clearTimeout(t); }
}
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type,x-key');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  if (process.env.AUDIT_KEY && req.headers['x-key'] !== process.env.AUDIT_KEY) return res.status(401).json({ ok: false, error: 'Wrong access code' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  const cc = String((b && b.cc) || '').replace(/[^a-z,]/gi, '').toLowerCase();
  const loc = String((b && b.loc) || '').slice(0, 120);
  const tags = ((b && b.tags) || []).filter(t => /^[a-z_:]+=[a-z_]+$/.test(t)).slice(0, 6);
  if (!loc || !tags.length) return res.status(400).json({ ok: false, error: 'loc/tags missing' });
  const t0 = Date.now();
  try {
    let gj;
    try {
      const g = await tf('https://nominatim.openstreetmap.org/search?format=json&limit=1' + (cc ? '&countrycodes=' + cc : '') + '&q=' + encodeURIComponent(loc), { headers: { 'user-agent': UA, 'accept-language': 'en' } }, 10000);
      if (!g.ok) throw new Error('HTTP ' + g.status);
      gj = await g.json();
    } catch (e) { return res.status(200).json({ ok: false, error: 'Area lookup fail: ' + String(e.message || e).slice(0, 80) }); }
    if (!gj.length) return res.status(200).json({ ok: false, error: 'Area nahi mila. Spelling check karo (jaise "Austin, Texas").' });
    const bb = gj[0].boundingbox, bbox = `${bb[0]},${bb[2]},${bb[1]},${bb[3]}`;
    const q = '[out:json][timeout:25];(' + tags.map(t => { const [k, v] = t.split('='); return `nwr["${k}"="${v}"]["name"](${bbox});`; }).join('') + ');out center tags 400;';
    let last = '';
    for (const ep of EP) {
      if (Date.now() - t0 > 24000) break;
      try {
        const r = await tf(ep, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA }, body: 'data=' + encodeURIComponent(q) }, 11000);
        if (!r.ok) { last = 'HTTP ' + r.status; continue; }
        const j = await r.json();
        return res.status(200).json({ ok: true, elements: j.elements || [], server: new URL(ep).hostname });
      } catch (e) { last = e.name === 'AbortError' ? 'timeout' : String(e.message || e).slice(0, 60); }
    }
    return res.status(200).json({ ok: false, error: 'OSM servers abhi vyast hain (' + last + '). 2-3 minute baad try karo, ya "Websites paste karo" tab use karo.' });
  } catch (e) { return res.status(200).json({ ok: false, error: String(e.message || e).slice(0, 100) }); }
};
