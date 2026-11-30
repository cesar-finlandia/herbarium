// The view model behind the settings and account screen: the cap rules and
// the deletion confirmation phrase. Pure functions.
export const DELETE_PHRASE = "DELETE MY ACCOUNT";

export function settingsErrors(input: {
  dailyCloudCap: number;
  operatorMax: number;
}): string[] {
  if (input.dailyCloudCap < 0) return ["The daily cloud cap cannot be negative."];
  if (input.dailyCloudCap > input.operatorMax) {
    return [`The daily cloud cap is at most ${input.operatorMax}.`];
  }
  return [];
}

export function deletionReady(typed: string): boolean {
  return typed === DELETE_PHRASE;
}
