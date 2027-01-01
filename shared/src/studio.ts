import { z } from "./zod.ts";
import { packageSchema, resultSchema, workoutKinds } from "./schema.ts";

// Files the studio keeps in its data folder (a private folder or repo, separate from this public code repo).
// Layout, see docs/Datenformate.md:
//   fitcore-daten.json              marker with schemaVersion
//   pakete/<packageId>.json         packages sent to the phone (same format as in the link)
//   historie/<yyyy>/<resultId>.json one file per training

export const DATA_MARKER_FILE = "fitcore-daten.json";
export const PACKAGES_DIR = "pakete";
export const HISTORY_DIR = "historie";

/** Upper limits for files read from disk. Results and packages are untrusted input. */
export const MAX_RESULT_FILE_BYTES = 256 * 1024;
export const MAX_PACKAGE_FILE_BYTES = 512 * 1024;
export const MAX_HISTORY_FILE_BYTES = 512 * 1024;

export const dataMarkerSchema = z.object({
  v: z.literal(1),
  app: z.literal("fitcore-studio"),
  created: z.iso.datetime({ offset: true }),
});

export const storedPackageSchema = packageSchema;

export const historyEntrySchema = z.object({
  v: z.literal(1),
  importedAt: z.iso.datetime({ offset: true }),
  sourceFile: z.string().min(1).max(255),
  // Copied from the package at import time, so the history stays readable without the package file.
  workout: z
    .object({
      name: z.string().min(1).max(60),
      kind: z.enum(workoutKinds),
      loc: z.string().min(1).max(40),
    })
    .optional(),
  result: resultSchema,
});

export type DataMarker = z.infer<typeof dataMarkerSchema>;
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
