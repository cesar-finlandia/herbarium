// @fp/chassis tokens — count and budget

export function countTokens(text: string, model: string): number {
  if (text.length === 0) return 0;
  if (model === 'gpt-4' || model === 'gpt-4o' || model.startsWith('gpt-')) return Math.ceil(text.length / 4);
  if (model.startsWith('claude-')) return Math.ceil(text.length / 3.5);
  return Math.ceil(text.length / 4);
}

export interface FitResult { kept: string[]; dropped: string[]; tokens: number; }

export function fitToBudget(parts: string[], budgetTokens: number, model: string): FitResult {
  if (budgetTokens < 0 || parts.length > 1000) return { kept: [], dropped: parts.slice(), tokens: 0 };
  const tokensPerPart = parts.map((p) => countTokens(p, model));
  let runningTokens = 0;
  const kept: string[] = [];
  const dropped: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const t = tokensPerPart[i]!;
    if (runningTokens + t <= budgetTokens) {
      kept.push(parts[i]!);
      runningTokens += t;
    } else {
      dropped.push(parts[i]!);
    }
  }
  return { kept, dropped, tokens: runningTokens };
}
