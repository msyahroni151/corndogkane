export const trainingModes = { WITH_LEADER: "Training bersama leader", INDEPENDENT: "Training mandiri" };
export type TrainingMode = keyof typeof trainingModes;
export function trainingModeLabel(mode: string | null | undefined) {
  return mode ? trainingModes[mode as TrainingMode] || "Training" : "";
}
export function trainingRate(mode: string | null | undefined, outletRate: number) {
  if (mode === "WITH_LEADER") return 30000;
  if (mode && mode !== "INDEPENDENT") throw Error("Jenis training tidak valid.");
  return outletRate;
}

export function isTrainingLeader(employee: { position: string }) {
  return ["LEADER CREW", "LEADER AREA", "CREW BACKUP", "AREA SUPERVISOR"].includes(employee.position.trim().toUpperCase());
}
