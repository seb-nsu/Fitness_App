// A small folder abstraction over the File System Access API.
// The import logic only talks to `Folder`, so tests can run against an in-memory folder.

export interface FileInfo {
  name: string;
  size: number;
}

export interface Folder {
  readonly name: string;
  /** Files directly in this folder (no subfolders). */
  listFiles(): Promise<FileInfo[]>;
  /** Names of subfolders directly in this folder. */
  listFolders(): Promise<string[]>;
  hasFile(name: string): Promise<boolean>;
  /** Reads a file as UTF-8. Throws `FileTooLargeError` above `maxBytes`. */
  readText(name: string, maxBytes: number): Promise<string>;
  writeText(name: string, text: string): Promise<void>;
  remove(name: string): Promise<void>;
  /** Returns the subfolder, or null if it does not exist and `create` is false. */
  folder(name: string, create: boolean): Promise<Folder | null>;
}

export class FileTooLargeError extends Error {
  readonly fileName: string;
  readonly size: number;
  readonly maxBytes: number;

  constructor(fileName: string, size: number, maxBytes: number) {
    super(`${fileName} ist ${size} Bytes groß (erlaubt: ${maxBytes})`);
    this.fileName = fileName;
    this.size = size;
    this.maxBytes = maxBytes;
  }
}

/** Only plain names: no path separators, no "..", nothing Windows would reject. */
export function isSafeName(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= 200 &&
    name !== "." &&
    name !== ".." &&
    !/[\\/:*?"<>|\u0000-\u001f]/.test(name) &&
    !/[. ]$/.test(name)
  );
}

function checkName(name: string): void {
  if (!isSafeName(name)) throw new Error(`Ungültiger Dateiname: ${name}`);
}

/**
 * Moves a file into `target`. If a file with the same name exists there, a suffix is added.
 * Copy first, then delete, so an interruption never loses the file.
 */
export async function moveFile(from: Folder, name: string, target: Folder, maxBytes: number): Promise<string> {
  const text = await from.readText(name, maxBytes);
  let targetName = name;
  for (let i = 2; await target.hasFile(targetName); i++) {
    const dot = name.lastIndexOf(".");
    targetName = dot > 0 ? `${name.slice(0, dot)}-${i}${name.slice(dot)}` : `${name}-${i}`;
  }
  await target.writeText(targetName, text);
  await from.remove(name);
  return targetName;
}

function isNotFound(error: unknown): boolean {
  return error instanceof DOMException && (error.name === "NotFoundError" || error.name === "TypeMismatchError");
}

/** `Folder` backed by a real directory handle (Edge/Chrome). */
export class HandleFolder implements Folder {
  readonly handle: FileSystemDirectoryHandle;

  constructor(handle: FileSystemDirectoryHandle) {
    this.handle = handle;
  }

  get name(): string {
    return this.handle.name;
  }

  async listFiles(): Promise<FileInfo[]> {
    const files: FileInfo[] = [];
    for await (const entry of this.handle.values()) {
      if (entry.kind !== "file") continue;
      const file = await (entry as FileSystemFileHandle).getFile();
      files.push({ name: entry.name, size: file.size });
    }
    return files.sort((a, b) => a.name.localeCompare(b.name));
  }

  async listFolders(): Promise<string[]> {
    const names: string[] = [];
    for await (const entry of this.handle.values()) if (entry.kind === "directory") names.push(entry.name);
    return names.sort();
  }

  async hasFile(name: string): Promise<boolean> {
    checkName(name);
    try {
      await this.handle.getFileHandle(name);
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  async readText(name: string, maxBytes: number): Promise<string> {
    checkName(name);
    const file = await (await this.handle.getFileHandle(name)).getFile();
    if (file.size > maxBytes) throw new FileTooLargeError(name, file.size, maxBytes);
    return file.text();
  }

  async writeText(name: string, text: string): Promise<void> {
    checkName(name);
    const writable = await (await this.handle.getFileHandle(name, { create: true })).createWritable();
    try {
      await writable.write(text);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => undefined);
      throw error;
    }
  }

  async remove(name: string): Promise<void> {
    checkName(name);
    await this.handle.removeEntry(name);
  }

  async folder(name: string, create: boolean): Promise<Folder | null> {
    checkName(name);
    try {
      return new HandleFolder(await this.handle.getDirectoryHandle(name, { create }));
    } catch (error) {
      if (!create && isNotFound(error)) return null;
      throw error;
    }
  }
}
