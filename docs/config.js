/* ============================================================
   DAILY HISHAB — settings for YOUR copy of the app.
   Lines marked  >>> SET <<<  are the ones to fill in (see README.md).
   With GOOGLE_CLIENT_ID and REGISTRY_URL left empty the app still works:
   the book is kept on the device only, nothing is locked and no ads are shown.
   After changing this file, also raise BUILD in sw.js so phones pick it up.
   ============================================================ */
window.DH_CONFIG = {
  VERSION: '1.0',

  /* ---- Google sign-in and Drive sync ---- */
  GOOGLE_CLIENT_ID: '322989658239-4t2i71d870sh1q22vmri0rag94g5qa04.apps.googleusercontent.com',     // >>> SET <<< OAuth "Web application" client id, ends with .apps.googleusercontent.com
  REGISTRY_URL: 'https://script.google.com/macros/s/AKfycbxNWDMg99OxGId9pVgsWhO6w2uSFXvxu2vSBRBnFbpxQEcaXXosNQMDfcXlKnXuVqFq/exec',         // >>> SET <<< web-app URL of registry/Registry.gs (ends with /exec)
  GOOGLE_API_KEY: 'AIzaSyDjU34cR0-XX1LztgaEk8MZ_NLQleBb3-A',       // >>> SET <<< only needed for staff: lets a staff phone open the book the owner shared
  GOOGLE_APP_ID: '322989658239',        //             your Google Cloud project NUMBER (same purpose)

  /* ---- plans ---- */
  FREE_PLAN: true,          // false = a License Key is required to use the app
  // HOW PRO IS SOLD (build 30) — two ways, and the app keeps them apart, as Google Play's Payments policy asks:
  //   · INSIDE THE ANDROID APP: "Buy Pro" with Google Play (PLAY_PRODUCT_ID) and a box to type a License Key. Nothing
  //     there says where a key is bought: an app from Google Play may not lead its users to another way of paying.
  //   · OUTSIDE THE APP (a browser, a PC, the page pro.html): the key box, the line UPGRADE_HELP and the WhatsApp button.
  PLAY_PRODUCT_ID: '',      // >>> SET <<< the one-time product of Play Console (Monetize with Play → Products → One-time products), e.g. 'pro_lifetime'. Empty = no Google Play button
  UPGRADE_HELP: '',         // >>> SET <<< how to get a License Key — shown OUTSIDE the Android app only, e.g. 'Send ৳… by bKash / Nagad to 01XXXXXXXXX, then message us'
  WHATSAPP: '8801303023053',             // >>> SET <<< your WhatsApp number with the country code, digits only, e.g. '8801XXXXXXXXX'. Empty = none of these:
                            //   · Settings → Help & support, and "Problem with your key? Contact support" under the key box: SUPPORT. The message written for
                            //     the user says "I need help …" with their Google e-mail. Inside the Android app this is all there is — answer there as support.
                            //   · OUTSIDE the app only: "Message us on WhatsApp" in the upgrade box and on pro.html, for someone who wants a License Key.
  PLAY_URL: '',             // >>> SET <<< your Play Store page
  PRIVACY_URL: 'privacy.html',
  ANDROID_PACKAGE: '',      // >>> SET <<< your Android Package ID, e.g. 'bd.dailyhishab.app' (so only YOUR app counts as "the app")
  APP_TOKEN: '',            // optional: a word of 6+ letters; set the app's Start URL to  ./?twa=THAT-WORD

  /* ---- ads (Free plan only; Pro users never load an ad script) ----
     provider: 'off'  no ads (Pro pages then simply open for Free users)
               'test' labelled placeholders — use this first to see every placement
               'gpt'  real ads from Google Ad Manager: fill in the four ad unit paths ('/12345678/dailyhishab_banner') */
  ADS: {
    provider: 'test',
    banner: '',                         // 320×50, bottom of the Dashboard
    native: '',                         // bottom of every other page
    interstitial: '',                   // full screen, after an entry is saved
    rewarded: '',                       // full screen, opens a Pro page
    PRO_PAGES: ['tax', 'reports'],      // pages a Free user opens with a rewarded ad (Backup, Add staff, Add currency always are)
    REWARD_SKIP_SECONDS: 5,
    INTERSTITIAL_AFTER_ENTRY: true,
    INTERSTITIAL_MIN_GAP_SECONDS: 180,  // Google Play: never one full-screen ad right after another
    FREE_APP_ONLY: true                 // Free plan works only inside the Android app; Pro works everywhere
  },

  /* ---- sign-in on the device ---- */
  STAY_SIGNED_IN: true,     // true = after the first PIN the device opens straight to the Dashboard until Logout / Lock
  PIN_MAX_FAILS: 5,         // then locked for PIN_LOCK_SECONDS
  PIN_LOCK_SECONDS: 900,

  /* ---- Google Drive backups kept ---- */
  // Automatic backups in the owner's Google Drive, made at the first sync of a day:
  //   one a day (the last DAILY_KEEP are kept), one a week (WEEKLY_KEEP) and one a month (MONTHLY_KEEP: 36 = 3 years).
  //   MANUAL_KEEP: how many backups made with "Back up now" are kept.
  //   MONTHLY_REPORT: true = at the start of a month the Excel report of the month that ended is saved in Drive and
  //   e-mailed to every Admin (the owner's own note needs the Registry of build 29 or later — see the README).
  BACKUP: { DAILY_KEEP: 30, WEEKLY_KEEP: 10, MONTHLY_KEEP: 36, MANUAL_KEEP: 30, MONTHLY_REPORT: true }
};
