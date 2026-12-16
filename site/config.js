// Settings a maintainer may want to change. No build step: edit and push.
window.APP_CONFIG = {
  // Where "Report a correction" goes. For a Google Form, paste its pre-filled
  // link with the "Which page?" answer set to PAGE_NAME; the app swaps in the
  // name of the page the reader was on.
  FEEDBACK_URL: "https://docs.google.com/forms/d/e/1FAIpQLSfwypZENQ6q4aFpyYI7giP5U7cx44MMowwfsTWVTg568ksXzg/viewform?usp=pp_url&entry.903292027=PAGE_NAME",

  // The public JMO phone directory.
  DIRECTORY_URL: "https://lvhjmo.org/",

  // Prefix added in front of 5-digit extensions starting with 8, then dialled
  // as a Sydney (02) number: 86636 -> (02) 8738 6636. Must match
  // converter/phones.py EXT_PREFIX.
  EXT_PREFIX: "873",

  // The Liverpool Hospital switchboard. Wherever the guide says "Switch" or
  // "switchboard", the word becomes a call button for this number. Leave empty
  // to turn that off.
  SWITCH_NUMBER: "0287383000",
};
