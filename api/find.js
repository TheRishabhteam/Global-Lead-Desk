// POST /api/find { name, city } -> candidate official website URLs (best effort, via DuckDuckGo HTML)
const AGG = /(facebook|instagram|yelp|healthgrades|zocdoc|vitals|yellowpages|mapquest|linkedin|tiktok|youtube|twitter|x\.com|tripadvisor|bbb\.org|wikipedia|justdial|practo|doximity|webmd|ratemds|birdeye|superpages|manta|chamberofcommerce|foursquare|nextdoor|pinterest|google|bing|duckduckgo|yahoo|indeed|glassdoor|opencare|1800dentist|colleaguesnetwork|doctor\.com|usnews|angi|thumbtack|groupon|mindbodyonline|vagaro|booksy|fresha|apple\.com)/i;
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', 'content-type,x-key'); res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (process.env.AUDIT_KEY && req.headers['x-key'] !== process.env.AUDIT_KEY) return res.status(401).json({ ok: false, error: 'Wrong access code' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  const q = String(((b && b.name) || '') + ' ' + ((b && b.city) || '')).trim().slice(0, 140);
  if (!q) return res.status(400).json({ ok: false, error: 'name missing' });
  try {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 9000);
    const r = await fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'accept-language': 'en' } });
    clearTimeout(t);
    if (!r.ok) return res.status(200).json({ ok: false, error: 'Search engine ne jawab nahi diya (HTTP ' + r.status + ')' });
    const h = await r.text(); const out = []; const seen = new Set();
    for (const m of h.matchAll(/class="result__a"[^>]*href="([^"]+)"/g)) {
      let u = m[1].replace(/&amp;/g, '&'); const mm = u.match(/uddg=([^&]+)/); if (mm) u = decodeURIComponent(mm[1]);
      try { const x = new URL(u); if (!/^https?:$/.test(x.protocol) || AGG.test(x.hostname) || seen.has(x.hostname)) continue; seen.add(x.hostname); out.push(x.origin); } catch (e) {}
      if (out.length >= 3) break;
    }
    return res.status(200).json({ ok: true, candidates: out });
  } catch (e) { return res.status(200).json({ ok: false, error: e.name === 'AbortError' ? 'Search timeout' : String(e.message || e).slice(0, 80) }); }
};
