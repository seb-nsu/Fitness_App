export class PackageError extends Error {
  readonly code: "too-large" | "bad-encoding" | "bad-compression" | "bad-json" | "invalid" | "unknown-exercise";
  readonly details?: string[];
  constructor(code: PackageError["code"], message: string, details?: string[]) {
    super(message);
    this.name = "PackageError";
    this.code = code;
    this.details = details;
  }
}
