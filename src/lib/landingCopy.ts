/** Signed-out landing copy. Keep claims limited to features that exist today. */

export const LANDING_HEADLINE = "Turn a song into a";
export const LANDING_HEADLINE_ACCENT = "living Aura.";
export const LANDING_SUBHEAD =
  "Upload a song and watch it become a visual that moves with the music. Shape the look, then share it with the people who should hear it.";
export const LANDING_PRIMARY_CTA = "Upload a song";
export const LANDING_SIGNIN_CTA = "Sign in";
export const LANDING_FREE_NOTE = "Free to preview · No account needed";
export const LANDING_RIGHTS_NOTE = "Upload a track you have the rights to.";
export const LANDING_PLAY_SAMPLE = "Play a sample";
export const LANDING_ORB_HINT = "Drag to spin · tap to pulse · play a sample to hear it react";
export const LANDING_AURA_EXPLAINER =
  "An Aura is the living picture of one song. Color and motion come from the recording. You choose the mood words and the artist note people see.";
export const LANDING_AURA_DETAIL =
  "On the song page, people can also see details like tempo and key, next to the Aura and the words you write.";

export const LANDING_STEPS = [
  {
    n: "01",
    t: "Upload a song",
    d: "Drop an audio file. Streaming links come later, on your artist page.",
  },
  {
    n: "02",
    t: "Shape the Aura",
    d: "Keep mood words that fit, try a look, and add an artist note.",
  },
  {
    n: "03",
    t: "Share it",
    d: "Copy the song link, share your artist page, or save artwork.",
  },
] as const;
