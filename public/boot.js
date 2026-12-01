// Runs in the page head before anything is drawn. Served from this site, so
// the security policy can forbid inline scripts entirely.
//
// 1. Marks that scripts run (html.js), so scroll reveals may start hidden.
//    Without scripts nothing is ever hidden.
// 2. Plays the emblem intro on the first page of a visit, only for visitors who
//    have not asked for reduced motion (see app/components/BrandIntro.tsx).
(function () {
  var d = document.documentElement;
  d.classList.add("js");
  try {
    if (!sessionStorage.getItem("rcc-intro") && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      d.classList.add("intro-on");
      sessionStorage.setItem("rcc-intro", "1");
    }
  } catch (e) {
    /* storage can be unavailable (private browsing); the intro is simply skipped */
  }
})();
