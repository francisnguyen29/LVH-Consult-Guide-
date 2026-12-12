// Settings a maintainer may want to change. No build step: edit and push.
window.APP_CONFIG = {
  // Where "Report a correction" goes. A Google Form owned by the guide's
  // author is the best long-term target. Until then: a GitHub "new issue" page.
  FEEDBACK_URL: "https://github.com/francisnguyen29/LVH-Consult-Guide-/issues/new?labels=correction&title=Correction%3A+",

  // The public JMO phone directory.
  DIRECTORY_URL: "https://lvhjmo.org/",

  // Prefix added in front of 5-digit extensions starting with 8, then dialled
  // as a Sydney (02) number: 86636 -> (02) 8738 6636. Must match
  // converter/phones.py EXT_PREFIX.
  EXT_PREFIX: "873",
};
