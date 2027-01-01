(function () {
  var cfg = window.ANKUR_SITE_CONFIG || {};

  function safeUrl(raw, allowRelative) {
    if (typeof raw !== "string") return "";
    var value = raw.trim();
    if (!value) return "";
    if (allowRelative && /^(?!\/\/)[a-zA-Z0-9._\-/]+$/.test(value)) return value;
    try {
      var parsed = new URL(value);
      return parsed.protocol === "https:" ? parsed.href : "";
    } catch (_err) {
      return "";
    }
  }

  function wireLink(id, rawUrl, allowRelative) {
    var el = document.getElementById(id);
    if (!el) return false;
    var href = safeUrl(rawUrl, allowRelative);
    if (!href) {
      el.hidden = true;
      return false;
    }
    el.href = href;
    el.hidden = false;
    return true;
  }

  var hasApk = wireLink("btn-apk", cfg.apkUrl, false);
  var hasVideo = wireLink("btn-video", cfg.demoVideoUrl, false);
  wireLink("btn-repo", cfg.repoUrl, false);

  var pendingNote = document.getElementById("artifacts-pending");
  if (pendingNote) pendingNote.hidden = hasApk || hasVideo;

  var healthOk = wireLink("backend-health-link", cfg.backendHealthUrl, false);
  var healthRow = document.getElementById("backend-status-row");
  if (healthRow) healthRow.hidden = !healthOk;

  var hasPan = wireLink("btn-pan-specimen", cfg.panSpecimenUrl, true);
  var hasAadhaar = wireLink("btn-aadhaar-specimen", cfg.aadhaarSpecimenUrl, true);
  var specSection = document.getElementById("specimens");
  if (specSection) specSection.hidden = !(hasPan || hasAadhaar);

  if (typeof cfg.reviewerNote === "string" && cfg.reviewerNote.trim()) {
    var box = document.getElementById("reviewer-box");
    var txt = document.getElementById("reviewer-text");
    if (box && txt) {
      txt.textContent = cfg.reviewerNote.trim();
      box.hidden = false;
    }
  }
})();
