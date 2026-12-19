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

  // Other SWSLHD hospital switchboards, used when a line names that hospital
  // alongside "Switch" (e.g. HITH Fairfield / Campbelltown / Bankstown).
  OTHER_SWITCHES: {
    Fairfield: "0296168111",
    Campbelltown: "0246343000",
    Bankstown: "0297228000",
  },

  // The original guide, linked as "Open the full guide" for anything this copy misses.
  SOURCE_URL: "https://drive.google.com/file/d/1azyiwWv6TG8F8QMOVBx5d8PVb4TnA756/view",

  // Who looks after this site, shown on the About page. Leave empty to hide.
  MAINTAINER: "Francis Nguyen (JMO)",
  CONTACT: "lvhconsultguide@gmail.com",

  // "Email a screenshot" links open the phone's mail app addressed here (the app's owner).
  // Nothing is uploaded by the app itself. Leave empty to hide the links.
  SCREENSHOT_EMAIL: "lvhconsultguide@gmail.com",

  // Warn on the home page when the weekly copy hasn't run for this many days.
  STALE_DAYS: 10,
};
