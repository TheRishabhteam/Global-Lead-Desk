GLOBAL LEAD DESK - deploy (5 minute)
1. Naya GitHub repo banao (jaise global-lead-desk). Is zip ki saari files upload karo:
   index.html, api/audit.js, package.json, vercel.json
2. vercel.com -> Add New -> Project -> wo repo chuno -> Deploy. (Framework: Other)
3. (Recommended) Project -> Settings -> Environment Variables:
   AUDIT_KEY = koi lamba secret code. Redeploy karo.
   Phir site kholke Settings mein "Access code" mein wahi daalo.
   Isse koi aur tumhare server se websites fetch nahi kar sakta.
4. Site kholo, Settings bharo (naam, postal address). Google key optional.
Local par bina deploy khologe to audit nahi chalega. Settings mein "Audit API base URL" mein apni Vercel site ka link daal sakte ho.

v1.2 extra (optional):
- PSI_KEY (Vercel env var): Google PageSpeed API key. Bina key ke bhi chalta hai, par Google kabhi rate-limit laga deta hai.
- Naye files: api/find.js, api/speed.js, api/osm.js. Poora api folder upload karo.

v1.3:
- Naya: api/demo.js + api/_pt.js (live demo site har business ke liye). Poora api folder upload karo.
- IMPORTANT: demo link recipient ke liye public hona chahiye. Tool ko apne MAIN production domain se kholo (jaise global-lead-desk.vercel.app),
  na ki lambe deployment URL se, aur demo link ko Incognito window mein khol ke check karo. Agar login maange to Vercel > Settings > Deployment Protection band karo.
