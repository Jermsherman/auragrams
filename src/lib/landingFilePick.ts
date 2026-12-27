import { decodeOnce } from "@/lib/audioDecode";
import { MAX_AUDIO_BYTES, validateAudioFile } from "@/lib/audioStorage";

export const LANDING_AUDIO_ACCEPT = "audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm,.flac";
export const LANDING_AUDIO_FORMATS = "MP3, WAV, M4A, AAC, OGG, WEBM, or FLAC · 100 MB max";

export type LandingFileCheck =
  | { ok: true; file: File }
  | { ok: false; name: string; message: string };

export function checkLandingFileBasics(file: File): string | null {
  const typeError = validateAudioFile(file);
  if (typeError) return typeError;
  if (file.size > MAX_AUDIO_BYTES) {
    return "This file is over the 100 MB limit. Export a smaller MP3 or WAV and try again.";
  }
  if (file.size <= 0) return "This file is empty. Choose another recording.";
  return null;
}

/** Validate type, size, and that the browser can actually decode the recording. */
export async function validateLandingFile(file: File): Promise<LandingFileCheck> {
  const basic = checkLandingFileBasics(file);
  if (basic) return { ok: false, name: file.name, message: basic };
  const buffer = await decodeOnce(file);
  if (!buffer || !buffer.length || !Number.isFinite(buffer.duration) || buffer.duration <= 0) {
    return {
      ok: false,
      name: file.name,
      message: "We couldn't read this file as audio. Try an MP3 or WAV export of the track.",
    };
  }
  return { ok: true, file };
}
