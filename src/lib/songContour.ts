// Read a song's contour, tempo and key from a playable URL. Used to give
// Auras saved before audio identities existed a real waveform and trustworthy
// details. Display only — it never changes a saved Aura.

import { decodeArrayBuffer } from "./audioDecode";
import { assessAudio, buildAudioIdentity, monoFromBuffer, type AudioIdentity } from "./audioSignature";
import { detectKeyFromSamples, type KeyDetection } from "./keyDetect";

const MAX_BYTES = 40 * 1024 * 1024;

export type SongReading = { identity: AudioIdentity; key: KeyDetection | null };

export async function readSongFromUrl(url: string, signal?: AbortSignal): Promise<SongReading | null> {
  try {
    const res = await fetch(url, signal ? { signal } : undefined);
    if (!res.ok) return null;
    const size = Number(res.headers.get("content-length") ?? 0);
    if (size > MAX_BYTES) return null;
    const data = await res.arrayBuffer();
    if (data.byteLength > MAX_BYTES || signal?.aborted) return null;
    const buffer = await decodeArrayBuffer(data);
    if (!buffer || signal?.aborted) return null;
    const mono = monoFromBuffer(buffer);
    if (!assessAudio(mono, buffer.sampleRate).ok) return null;
    return {
      identity: buildAudioIdentity(mono, buffer.sampleRate),
      key: detectKeyFromSamples(mono, buffer.sampleRate),
    };
  } catch {
    return null;
  }
}
