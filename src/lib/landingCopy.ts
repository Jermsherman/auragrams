/** Signed-out landing copy. Keep claims limited to features that exist today. */

export const LANDING_HEADLINE = "Turn a song into a living Aura.";
export const LANDING_SUBHEAD =
  "Upload a track you have the rights to. Auragram builds a visual that moves with the music, then you can share the song or your artist page.";
export const LANDING_PRIMARY_CTA = "Upload a song";
export const LANDING_SIGNIN_CTA = "Sign in";
export const LANDING_FREE_NOTE = "Free to preview · No account needed";

export const LANDING_STEPS = [
  {
    n: "01",
    t: "Upload a song",
    d: "Drop an audio file. Streaming links come later, on your artist page.",
  },
  {
    n: "02",
    t: "Shape the Aura",
    d: "Keep mood words that fit, pick a core shape, and add an artist note.",
  },
  {
    n: "03",
    t: "Share it",
    d: "Copy the song link, share your artist page, or save artwork.",
  },
] as const;
