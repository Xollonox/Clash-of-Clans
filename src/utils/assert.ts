export class ContentError extends Error {
  public readonly issues: readonly string[];
  constructor(message: string, issues: readonly string[] = []) {
    super(issues.length ? `${message}\n - ${issues.join('\n - ')}` : message);
    this.name = 'ContentError';
    this.issues = issues;
  }
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

export function assertDefined<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) throw new Error(`Assertion failed: ${message}`);
  return value;
}

export function never(value: never, message = 'Unhandled case'): never {
  throw new Error(`${message}: ${String(value)}`);
}
