// Vercel serverless function: POST /api/audit  { url, booking }
// Fetches a public website (SSRF-protected), runs automatic checks, finds public contact emails.
const dns = require('dns').promises;
const net = require('net');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const MAX_BYTES = 1500000;

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase();
    if (x === '::1' || x === '::' || x.startsWith('fe80') || x.startsWith('fc') || x.startsWith('fd')) return true;
    if (x.startsWith('::ffff:')) return isPrivateIp(x.slice(7));
    return false;
  }
  return true;
}

async function safeUrl(u) {
  let url;
  try { url = new URL(u); } catch (e) { throw new Error('Invalid URL'); }
  if (!/^https?:$/.test(url.protocol)) throw new Error('Only http/https allowed');
  if (url.port && !['80', '443'].includes(url.port) && !process.env.ALLOW_PRIVATE) throw new Error('Port not allowed');
  if (process.env.ALLOW_PRIVATE) return url;
  const host = url.hostname;
  if (net.isIP(host)) { if (isPrivateIp(host)) throw new Error('Blocked address'); return url; }
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Blocked host');
  const addrs = await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some(a => isPrivateIp(a.address))) throw new Error('Blocked address');
  return url;
}

async function getPage(startUrl, timeoutMs) {
  let url = await safeUrl(startUrl);
  const t0 = Date.now();
  for (let hop = 0; hop < 5; hop++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(url.href, { redirect: 'manual', signal: ctl.signal, headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8', 'accept-language': 'en-US,en;q=0.9', 'upgrade-insecure-requests': '1', 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'none', 'sec-fetch-user': '?1' } });
    } finally { clearTimeout(timer); }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) break;
      url = await safeUrl(new URL(loc, url).href);
      continue;
    }
    const ct = res.headers.get('content-type') || '';
    let html = '';
    if (/text\/html|xhtml|^$/i.test(ct)) {
      const reader = res.body.getReader();
      const chunks = []; let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length; chunks.push(value);
        if (size > MAX_BYTES) { try { await reader.cancel(); } catch (e) {} break; }
      }
      html = Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');
    }
    return { status: res.status, finalUrl: url.href, html, ms: Date.now() - t0, ct };
  }
  throw new Error('Too many redirects');
}

function decodeCf(hex) {
  try { const k = parseInt(hex.substr(0, 2), 16); let s = ''; for (let i = 2; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.substr(i, 2), 16) ^ k); return s; } catch (e) { return ''; }
}
function findEmails(html, host) {
  const out = new Set();
  let dec = html.replace(/&#x0*40;|&#0*64;|&commat;|%40|\\u0040/gi, '@').replace(/&#x0*2e;|&#0*46;|&period;/gi, '.')
    .replace(/\s*[\[(]\s*at\s*[\])]\s*/gi, '@').replace(/\s*[\[(]\s*dot\s*[\])]\s*/gi, '.');
  (dec.match(/[a-z0-9._%+\-]+@[a-z0-9\-]+(?:\.[a-z0-9\-]+)*\.[a-z]{2,}/gi) || []).forEach(e => out.add(e.toLowerCase()));
  (html.match(/data-cfemail="([0-9a-f]+)"/gi) || []).forEach(m => { const e = decodeCf(m.match(/"([0-9a-f]+)"/)[1]); if (e.includes('@')) out.add(e.toLowerCase()); });
  (html.match(/\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/gi) || []).forEach(m => { const e = decodeCf(m.split('#')[1]); if (e.includes('@')) out.add(e.toLowerCase()); });
  const bad = /\.(png|jpe?g|gif|webp|svg|css|js|woff2?)$|sentry|wixpress|example\.|domain\.com|your@|user@|name@|email@|@2x|schema\.org|godaddy|wordpress\.|squarespace|yourdomain|yourname|test@|noreply|no-reply|donotreply/i;
  const root = host.replace(/^www\./, '').split('.').slice(-2).join('.');
  const list = [...out].map(e => e.replace(/^[.\-_%+]+|[.\-]+$/g, '')).filter(e => e.includes('@') && !bad.test(e));
  const score = e => (e.split('@')[1].endsWith(root) ? 0 : 5) + (/^(info|contact|hello|office|appointments?|reception|frontdesk|admin|team|care|hi|smile|book)@/.test(e) ? 0 : 1);
  return [...new Set(list)].sort((a, b) => score(a) - score(b)).slice(0, 4);
}
function strip(html) { return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim(); }

function analyse(r, opts) {
  const h = r.html, low = h.toLowerCase(), P = [], tech = [];
  const add = (id, w, ui, email) => P.push({ id, w, ui, email });
  const u = new URL(r.finalUrl);
  const year = new Date().getFullYear();
  if (u.protocol !== 'https:') add('no_https', 20, 'Site is not on HTTPS (browsers show "Not secure")', 'the site loads without HTTPS, so browsers show a "Not secure" warning to visitors');
  if (!/<meta[^>]+name=["']viewport["']/i.test(h)) add('no_viewport', 20, 'No mobile viewport tag: likely not mobile-friendly', 'there is no mobile viewport setting, so the pages may not display properly on phones');
  if (r.ms > 3000) add('slow', 8, `Slow to respond (${(r.ms / 1000).toFixed(1)}s)`, `the site was slow to respond when I tested it (about ${(r.ms / 1000).toFixed(1)} seconds)`);
  const title = (h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  const t = title ? title.replace(/\s+/g, ' ').trim() : '';
  if (!t) add('no_title', 8, 'Missing page title', 'the homepage is missing a proper page title, which matters for Google results');
  else if (t.length < 10) add('short_title', 4, `Very short page title ("${t}")`, 'the homepage title is very short and does not say what you do or where');
  if (!/<meta[^>]+name=["']description["'][^>]*content=["'][^"']{20,}/i.test(h) && !/<meta[^>]+content=["'][^"']{20,}["'][^>]*name=["']description["']/i.test(h)) add('no_meta', 6, 'No meta description', 'there is no meta description, so Google decides what to show under your name in search results');
  if (!/<h1[\s>]/i.test(h)) add('no_h1', 5, 'No H1 heading on the homepage', 'the homepage has no main (H1) heading');
  const text = strip(h);
  const spa = /id=["'](root|app|__next)["']|__NEXT_DATA__|ng-app|data-reactroot/i.test(h);
  if (text.length < 500 && !spa) add('thin', 8, `Very little text on the homepage (${text.length} chars)`, 'the homepage has very little written content for visitors and search engines');
  const tel = /href=["']tel:/i.test(h);
  if (!tel) add('no_tel', 6, 'No tap-to-call phone link', 'the phone number is not a tap-to-call link, which makes it harder for mobile visitors to call you');
  const booking = /book(ing)?\s*(now|online|an?\s*appointment)|schedule\s*(an?\s*)?(appointment|visit|consult)|request\s*(an?\s*)?(appointment|consult)|reserve|calendly|zocdoc|janeapp|mindbody|acuityscheduling|squareup\.com\/appointments|vagaro|booksy|simplepractice|nexhealth|localmed|opentable/i.test(h);
  if (opts.booking && !booking) add('no_booking', 12, 'No online booking / appointment button found', 'I could not find an online booking or "request appointment" button on the homepage');
  if (!/<form[\s>]/i.test(h) && !booking) add('no_form', 4, 'No contact form or booking form', 'there is no contact or booking form on the homepage');
  const years = [...h.matchAll(/(?:©|&copy;|copyright)[^<]{0,40}?(20\d\d|19\d\d)/gi)].map(m => +m[1]);
  if (years.length) { const y = Math.max(...years); if (y <= year - 2) add('old_year', 8, `Footer says © ${y} (looks outdated)`, `the footer still says © ${y}, which can make the site look abandoned`); }
  if (/<marquee|<blink|<frameset|<font[\s>]|<center[\s>]|shockwave-flash|\.swf/i.test(h)) add('old_tags', 8, 'Uses very old HTML (font/center/marquee/flash)', 'the site is built with very old HTML techniques that modern browsers and phones handle poorly');
  const imgs = [...h.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
  if (imgs.length >= 3) { const miss = imgs.filter(i => !/\balt=["'][^"']+["']/i.test(i)).length; if (miss / imgs.length >= 0.3) add('alt', 5, `${miss} of ${imgs.length} images have no alt text`, `${miss} of ${imgs.length} images have no alt text, which hurts accessibility and image search`); }
  const jq = h.match(/jquery[-.](\d)\.(\d+)/i); if (jq && +jq[1] < 3) add('old_jq', 3, `Old jQuery ${jq[1]}.${jq[2]}`, 'it loads a very old version of jQuery');
  const gen = (h.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)/i) || [])[1];
  if (gen) tech.push(gen);
  if (/wix\.com|wixstatic/i.test(low)) tech.push('Wix'); if (/squarespace/i.test(low)) tech.push('Squarespace'); if (/wp-content|wp-includes/i.test(low)) tech.push('WordPress'); if (/weebly/i.test(low)) tech.push('Weebly'); if (/godaddy|secureserver/i.test(low)) tech.push('GoDaddy builder'); if (/elementor/i.test(low)) tech.push('Elementor'); if (/shopify/i.test(low)) tech.push('Shopify');
  const emails = findEmails(h, u.hostname);
  const phones = [...new Set((h.match(/href=["']tel:([+\d\-\s().]{7,20})/gi) || []).map(x => x.replace(/.*tel:/i, '').trim()))].slice(0, 2);
  const score = Math.max(0, 100 - P.reduce((s, p) => s + p.w, 0));
  P.sort((a, b) => b.w - a.w);
  return { score, problems: P, tech: [...new Set(tech)], emails, phones, title: t, textLen: text.length, links: [...h.matchAll(/href=["']([^"'#]+)["']/gi)].map(m => m[1]) };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type,x-key');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  if (process.env.AUDIT_KEY && req.headers['x-key'] !== process.env.AUDIT_KEY) return res.status(401).json({ ok: false, error: 'Wrong access code' });
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  let target = String((body && body.url) || '').trim();
  if (!target) return res.status(400).json({ ok: false, error: 'url missing' });
  if (!/^https?:\/\//i.test(target)) target = 'https://' + target;
  try {
    let page;
    if (body && typeof body.html === 'string' && body.html.length > 200) {
      const pu = new URL(target); page = { status: 200, finalUrl: pu.href, html: body.html.slice(0, MAX_BYTES), ms: 0 };
      const a0 = analyse(page, { booking: !!body.booking }); a0.pagesChecked = 1; delete a0.links; a0.ms = 0;
      return res.status(200).json(Object.assign({ ok: true, finalUrl: page.finalUrl, pasted: true }, a0));
    }
    try { page = await getPage(target, 9000); }
    catch (e) {
      const code = (e.cause && e.cause.code) || '';
      if (/CERT|SSL|TLS|UNABLE_TO_VERIFY|DEPTH_ZERO|SELF_SIGNED/i.test(code + e.message)) return res.status(200).json({ ok: true, finalUrl: target, ssl: true, score: 40, problems: [{ id: 'ssl', w: 60, ui: 'SSL certificate problem: browsers may block the site', email: 'the site shows a security certificate error in browsers, which can stop visitors from reaching it' }], tech: [], emails: [], phones: [], title: '' });
      if (!/^https:\/\/www\./i.test(target) && /ENOTFOUND|fetch failed|abort/i.test(e.message + code) && /^https?:\/\/[^/]+$/i.test(target)) {
        try { page = await getPage(target.replace('://', '://www.'), 9000); } catch (e2) { throw e; }
      } else throw e;
    }
    if ([429, 500, 502, 503, 504].includes(page.status)) { await new Promise(r => setTimeout(r, 1200)); try { page = await getPage(target, 9000); } catch (e) {} }
    if (page.status >= 400) return res.status(200).json({ ok: false, error: page.status === 403 || page.status === 429 ? 'Site ne automatic check block kiya (HTTP ' + page.status + '). Site khud khol ke dekho.' : 'Site returned HTTP ' + page.status });
    if (!page.html) return res.status(200).json({ ok: false, error: 'Not an HTML page' });
    const a = analyse(page, { booking: !!(body && body.booking) });
    // look for emails on contact-ish pages (linked ones + common paths)
    let pagesChecked = 1;
    if (a.emails.length < 1) {
      const base = new URL(page.finalUrl);
      const linked = a.links.filter(l => /contact|about|team|staff|appointment|location|reach|connect|book|doctor|meet|visit|our-practice|practice/i.test(l)).map(l => { try { return new URL(l, base).href.split('#')[0]; } catch (e) { return null; } }).filter(x => x && new URL(x).hostname === base.hostname);
      const guess = ['/contact', '/contact-us', '/contact-us/', '/about', '/about-us', '/contact/'].map(p => base.origin + p);
      const cands = [...new Set(linked.concat(guess))].filter(x => x !== page.finalUrl).slice(0, 7);
      const more = await Promise.all(cands.map(c => getPage(c, 6000).catch(() => null)));
      const set = new Set();
      more.forEach(m => { if (m && m.status < 400 && m.html) { pagesChecked++; findEmails(m.html, base.hostname).forEach(e => set.add(e)); } });
      a.emails = [...set].slice(0, 4);
    }
    a.pagesChecked = pagesChecked;
    delete a.links;
    return res.status(200).json(Object.assign({ ok: true, finalUrl: page.finalUrl, ms: page.ms }, a));
  } catch (e) {
    return res.status(200).json({ ok: false, error: e.name === 'AbortError' ? 'Site timed out (no response in 9s)' : String(e.message || e).slice(0, 120) });
  }
};
