/**
 * The financial database is native-first. The web preview intentionally keeps
 * the dashboard shell available without opening Expo SQLite's WASM worker,
 * which requires browser cross-origin isolation for SharedArrayBuffer.
 */
export const sqlite = {
  withTransactionSync: () => { throw new Error("SQLite ledger actions require the Android app."); }
} as unknown as typeof import("./client").sqlite;

export const db = undefined as unknown as typeof import("./client").db;

export async function initializeDatabase() {
  throw new Error("SQLite database initialization requires the Android app.");
}
