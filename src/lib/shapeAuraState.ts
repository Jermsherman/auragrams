import { MAX_ACCEPTED_MOODS } from "./moodGroups";
import type { MoodCandidate } from "./moodDetect";

export type ShapeAuraState = {
  candidates: MoodCandidate[];
  currentAudition: MoodCandidate | null;
  acceptedMoods: string[];
  auditionIndex: number;
  history: string[][];
  skippedIds: string[];
  mixConfirmedEmpty: boolean;
};

export function emptyShapeAuraState(): ShapeAuraState {
  return {
    candidates: [],
    currentAudition: null,
    acceptedMoods: [],
    auditionIndex: 0,
    history: [],
    skippedIds: [],
    mixConfirmedEmpty: false,
  };
}

function snapshot(state: ShapeAuraState): string[] {
  return [...state.acceptedMoods];
}

function withHistory(state: ShapeAuraState, nextMoods: string[]): ShapeAuraState {
  return {
    ...state,
    history: [...state.history, snapshot(state)],
    acceptedMoods: nextMoods,
    mixConfirmedEmpty: nextMoods.length === 0 ? state.mixConfirmedEmpty : false,
  };
}

export function cacheCandidates(state: ShapeAuraState, candidates: MoodCandidate[]): ShapeAuraState {
  return { ...state, candidates: candidates.map((c) => ({ ...c })) };
}

export function startReveal(state: ShapeAuraState): ShapeAuraState {
  const next = state.candidates.find((c) => !state.acceptedMoods.includes(c.moodId) && !state.skippedIds.includes(c.moodId))
    ?? state.candidates[0]
    ?? null;
  const idx = next ? Math.max(0, state.candidates.findIndex((c) => c.moodId === next.moodId)) : 0;
  return { ...state, currentAudition: next, auditionIndex: idx };
}

export function auditionAt(state: ShapeAuraState, index: number): ShapeAuraState {
  if (state.candidates.length === 0) return { ...state, currentAudition: null, auditionIndex: 0 };
  const i = ((index % state.candidates.length) + state.candidates.length) % state.candidates.length;
  return { ...state, auditionIndex: i, currentAudition: state.candidates[i] ?? null };
}

export function nextIdea(state: ShapeAuraState): ShapeAuraState {
  const current = state.currentAudition;
  const skipped = current && !state.skippedIds.includes(current.moodId)
    ? [...state.skippedIds, current.moodId]
    : state.skippedIds;
  if (state.candidates.length === 0) return { ...state, currentAudition: null, skippedIds: skipped };
  for (let step = 1; step <= state.candidates.length; step++) {
    const i = (state.auditionIndex + step) % state.candidates.length;
    const cand = state.candidates[i];
    if (cand && !state.acceptedMoods.includes(cand.moodId)) {
      return { ...state, skippedIds: skipped, auditionIndex: i, currentAudition: cand };
    }
  }
  return { ...state, skippedIds: skipped, currentAudition: null };
}

export function keepAudition(state: ShapeAuraState): ShapeAuraState {
  const word = state.currentAudition?.moodId;
  if (!word) return state;
  if (state.acceptedMoods.includes(word)) return nextIdea({ ...state, currentAudition: state.currentAudition });
  if (state.acceptedMoods.length >= MAX_ACCEPTED_MOODS) return state;
  const next = withHistory(state, [...state.acceptedMoods, word]);
  return nextIdea({ ...next, currentAudition: state.currentAudition, auditionIndex: state.auditionIndex });
}

export function addManualMood(state: ShapeAuraState, mood: string): ShapeAuraState {
  if (!mood || state.acceptedMoods.includes(mood)) return state;
  if (state.acceptedMoods.length >= MAX_ACCEPTED_MOODS) return state;
  return withHistory(state, [...state.acceptedMoods, mood]);
}

export function swapMood(state: ShapeAuraState, remove: string, add: string): ShapeAuraState {
  if (!state.acceptedMoods.includes(remove) || state.acceptedMoods.includes(add)) return state;
  return withHistory(
    state,
    state.acceptedMoods.map((m) => (m === remove ? add : m)),
  );
}

export function removeMood(state: ShapeAuraState, mood: string): ShapeAuraState {
  if (!state.acceptedMoods.includes(mood)) return state;
  return withHistory(state, state.acceptedMoods.filter((m) => m !== mood));
}

export function setLeadMood(state: ShapeAuraState, mood: string): ShapeAuraState {
  if (!state.acceptedMoods.includes(mood) || state.acceptedMoods[0] === mood) return state;
  return withHistory(state, [mood, ...state.acceptedMoods.filter((m) => m !== mood)]);
}

export function undoMoods(state: ShapeAuraState): ShapeAuraState {
  if (state.history.length === 0) return state;
  const prev = state.history[state.history.length - 1] ?? [];
  return {
    ...state,
    history: state.history.slice(0, -1),
    acceptedMoods: [...prev],
  };
}

export function continueWithoutMoods(state: ShapeAuraState): ShapeAuraState {
  return {
    ...state,
    currentAudition: null,
    acceptedMoods: [],
    history: state.acceptedMoods.length ? [...state.history, snapshot(state)] : state.history,
    mixConfirmedEmpty: true,
  };
}

export function clearAudition(state: ShapeAuraState): ShapeAuraState {
  return { ...state, currentAudition: null };
}

/** Preview may include the auditioned word; submit never does. */
export function moodsForPreview(state: ShapeAuraState, withMood: boolean): string[] {
  if (!withMood || !state.currentAudition) return [...state.acceptedMoods];
  const word = state.currentAudition.moodId;
  if (state.acceptedMoods.includes(word)) return [...state.acceptedMoods];
  return [...state.acceptedMoods, word].slice(0, MAX_ACCEPTED_MOODS);
}

export function moodsForSubmit(state: ShapeAuraState): string[] {
  return [...state.acceptedMoods];
}

export function revealTwice(state: ShapeAuraState): [MoodCandidate[], MoodCandidate[]] {
  return [state.candidates.map((c) => ({ ...c })), state.candidates.map((c) => ({ ...c }))];
}
