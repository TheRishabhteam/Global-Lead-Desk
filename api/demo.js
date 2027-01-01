// GET /api/demo?n=Business&c=City&i=niche&w=phone&by=YourName&em=you@mail.com&t=theme
// Renders a live sample website (premium template) for one business. Sample wording only, nothing fabricated.
const PT = require('./_pt.js');
const E = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function ik(n) {
  n = (n || '').toLowerCase();
  if (/dent|ortho|teeth|smile/.test(n)) return 'dental';
  if (/spa|aesthetic|skin|derma|botox|laser|beauty|cosmetic|facial/.test(n)) return 'spa';
  if (/salon|hair|barber/.test(n)) return 'salon';
  if (/chiro|physio|wellness|yoga|massage|therap|health|clinic|acupunct|pilates/.test(n)) return 'wellness';
  if (/gym|fitness|crossfit/.test(n)) return 'gym';
  if (/law|attorney|legal/.test(n)) return 'law';
  if (/restaurant|cafe|bistro|kitchen/.test(n)) return 'restaurant';
  if (/real ?estate|realtor|property/.test(n)) return 'realestate';
  if (/interior|design/.test(n)) return 'interior';
  if (/photo/.test(n)) return 'photography';
  return 'generic';
}
const TH = { dental: 'clinic-teal', spa: 'plum-luxe', wellness: 'sage-garden', salon: 'blush-rose', gym: 'bold-ember', law: 'legal-navy', restaurant: 'terracotta', realestate: 'noir-gold', interior: 'editorial-mono', photography: 'editorial-mono', generic: 'sky-trust' };
module.exports = (req, res) => {
  const q = req.query || {};
  const name = String(q.n || 'Your Business').slice(0, 70), city = String(q.c || '').slice(0, 60), by = String(q.by || '').slice(0, 50), em = String(q.em || '').slice(0, 80);
  const key = ik(q.i || ''); const valid = PT.THEMES.map(t => t.id);
  const theme = valid.includes(q.t) ? q.t : TH[key] || 'sky-trust';
  let html;
  try { html = PT.build(theme, { bn: name, loc: city, wa: String(q.w || '').slice(0, 20), ext: '', svc: null, ik: key, feats: ['sticky_header', 'back_top', 'scroll_bar'] }); }
  catch (e) { res.status(500).send('Demo error'); return; }
  const contact = em && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(em) ? ` · <a href="mailto:${E(em)}?subject=${encodeURIComponent('Demo website for ' + name)}" style="color:#ffd58a;font-weight:700">${E(em)}</a>` : '';
  const bar = `<div style="position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:#1d1428;color:#fff;font:13px/1.4 system-ui,Arial,sans-serif;padding:10px 14px;text-align:center;box-shadow:0 -4px 18px rgba(0,0,0,.25)">✨ Demo preview for <b>${E(name)}</b>${by ? ' prepared by ' + E(by) : ''}. Sample wording only. It can be customised with your real photos, services and details${contact}</div>`;
  html = html.replace(/on WhatsApp/gi, 'online').replace(/a WhatsApp message/gi, 'a message').replace(/WhatsApp/g, 'message');
  html = html.replace(/<head[^>]*>/i, m => m + '<meta name="robots" content="noindex,nofollow">').replace(/<body[^>]*>/i, m => m + bar).replace(/<\/body>/i, '<div style="height:56px"></div></body>');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).send(html);
};
