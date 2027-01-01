// Single configuration file for the Ankur GHCI 27 demo landing page.
// Leave any field empty ("") to keep its button/section automatically hidden
// until the real artifact URL or user-supplied fictional specimen is ready.
// NEVER place API keys, passwords, or admin credentials in this file.
window.ANKUR_SITE_CONFIG = {
  // Actual EAS preview APK download URL (e.g. "https://expo.dev/artifacts/eas/....apk")
  apkUrl: "https://expo.dev/artifacts/eas/kW_8nTlCW2bFJ2RavIqfmaSMcec46y7l_dPVeerBegc.apk",

  // Recorded demo video URL (e.g. YouTube / Loom / Drive link)
  demoVideoUrl: "",

  // Public GitHub repository URL
  repoUrl: "https://github.com/AnyaK393/udyamsaathi-ghci27",

  // Hosted HTTPS backend health URL (optional display check)
  backendHealthUrl: "https://udyamsaathi-ghci27-production.up.railway.app/health",

  // User-supplied fictional DEMO/SPECIMEN image paths (never generate or commit real IDs)
  panSpecimenUrl: "assets/your-pan-file.png",
  aadhaarSpecimenUrl: "assets/your-aadhaar-file.png",

  // Optional non-privileged reviewer note (only if you intentionally share a demo login)
  reviewerNote: "Prefer to jump straight into a populated founder journey? You can sign in as Founder username 'sunita' (password 'demo123'), or sign up for a fresh isolated account. First request after idle time may take up to 30s to wake the backend. Use only fictional DEMO/SPECIMEN images for OCR — never real ID cards",
};
