// Settings a maintainer may want to change. No build step: edit and push.
window.APP_CONFIG = {
  // Where "Report a correction" goes. For a Google Form, paste its pre-filled
  // link with the "Which page?" answer set to PAGE_NAME; the app swaps in the
  // name of the page the reader was on.
  FEEDBACK_URL: "https://github.com/francisnguyen29/LVH-Consult-Guide-/issues/new?labels=correction&title=Correction%3A+",

  // The public JMO phone directory.
  DIRECTORY_URL: "https://lvhjmo.org/",

  // Prefix added in front of 5-digit extensions starting with 8, then dialled
  // as a Sydney (02) number: 86636 -> (02) 8738 6636. Must match
  // converter/phones.py EXT_PREFIX.
  EXT_PREFIX: "873",
};
