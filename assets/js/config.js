/* ==========================================================================
   Cadence by Corvexsa — site configuration (2026-11-21: accounts, no keys)

   API      the Cadence API (Cloudflare Worker services/cadence-api in the
            remake repo). EMPTY = payments not switched on yet: the paid
            buttons stay "Opening soon" and nothing can charge anyone.
   FIREBASE the Firebase web config for Google sign-in. These values are
            public by design (they identify the project, they grant nothing).

   Loaded before site.js and account.js on every page.
   ========================================================================== */

window.CADENCE_CONFIG = {
  /* Base URL of Cadence's licence service, with no trailing slash. The pages call:
       GET {LICENSE_API}/stats                    -> { founders?: { sold, limit, left } }   (pricing.html)
       GET {LICENSE_API}/verify?email=...&key=... -> { valid, tier, plan?, paid_until?, since, ... }  (account.html)
       GET {LICENSE_API}/license?session_id=...   -> { key, email, tier?, plan?, seatKeys?, ... }   (thanks.html)
     Both the v1 answers (old keys: { valid, tier: 'pro', since } / { key, email })
     and the v2 answers (tier founder / pro / studio) are understood. The service
     must list this site's origin in its ALLOWED_ORIGINS, or the browser blocks
     the answer. Empty: account.html and thanks.html say checks aren't connected. */
  API: 'https://cadence-api.corvexsa.com',
  FIREBASE: {
    apiKey: 'AIzaSyBg53flKUyl9SFs2bZ90JW7_BJuBT_6SdQ',
    authDomain: 'cadence-848d8.firebaseapp.com',
    projectId: 'cadence-848d8',
    appId: '1:47735061362:web:f63fd2b30613dc8aa1fbeb'
  },
  /* the Founders count on pricing.html reads {LICENSE_API}/stats: same as API */
  LICENSE_API: 'https://cadence-api.corvexsa.com',

  /* The support address shown on every contact line. It must be a Corvexsa
     address, never a personal one. Empty: the pages show "[SUPPORT EMAIL]". */
  SUPPORT_EMAIL: 'support@corvexsa.com'
};
