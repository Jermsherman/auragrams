/** Generation counter so a replaced file cannot apply a stale analysis result. */

export function startAnalysisRun(activeRun: number): number {
  return activeRun + 1;
}

export function analysisRunIsCurrent(activeRun: number, finishedRun: number): boolean {
  return activeRun === finishedRun;
}
