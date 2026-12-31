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
