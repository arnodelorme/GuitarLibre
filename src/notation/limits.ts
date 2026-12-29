/** Largest file accepted for import. Real Guitar Pro files are far below 1 MB without audio. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Largest unpacked content of a zipped file, against files made to exhaust the memory. */
export const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;

/** Time given to read a file before it is given up. */
export const READ_TIMEOUT_MS = 20_000;
