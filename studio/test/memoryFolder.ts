import { FileTooLargeError, isSafeName, type FileInfo, type Folder } from "../src/folder.ts";

/** In-memory stand-in for a directory handle. */
export class MemoryFolder implements Folder {
  readonly files = new Map<string, string>();
  readonly folders = new Map<string, MemoryFolder>();
  /** File names whose next remove() should fail, to simulate a locked file. */
  readonly lockedFiles = new Set<string>();

  readonly name: string;

  constructor(name = "root") {
    this.name = name;
  }

  private check(name: string) {
    if (!isSafeName(name)) throw new Error(`Ungültiger Dateiname: ${name}`);
  }

  async listFiles(): Promise<FileInfo[]> {
    return [...this.files].map(([name, text]) => ({ name, size: new TextEncoder().encode(text).length })).sort((a, b) => a.name.localeCompare(b.name));
  }
  async listFolders(): Promise<string[]> {
    return [...this.folders.keys()].sort();
  }
  async hasFile(name: string) {
    this.check(name);
    return this.files.has(name);
  }
  async readText(name: string, maxBytes: number) {
    this.check(name);
    const text = this.files.get(name);
    if (text === undefined) throw new DOMException(`${name} fehlt`, "NotFoundError");
    const size = new TextEncoder().encode(text).length;
    if (size > maxBytes) throw new FileTooLargeError(name, size, maxBytes);
    return text;
  }
  async writeText(name: string, text: string) {
    this.check(name);
    this.files.set(name, text);
  }
  async remove(name: string) {
    this.check(name);
    if (this.lockedFiles.has(name)) throw new DOMException("gesperrt", "NoModificationAllowedError");
    if (!this.files.delete(name)) throw new DOMException(`${name} fehlt`, "NotFoundError");
  }
  async folder(name: string, create: boolean): Promise<MemoryFolder | null> {
    this.check(name);
    let sub = this.folders.get(name);
    if (!sub && create) this.folders.set(name, (sub = new MemoryFolder(name)));
    return sub ?? null;
  }

  /** Test helper: walk a path like "historie/2026". */
  at(path: string): MemoryFolder | undefined {
    let dir: MemoryFolder | undefined = this;
    for (const part of path.split("/")) dir = dir?.folders.get(part);
    return dir;
  }
}
