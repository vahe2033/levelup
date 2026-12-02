declare module "node:sqlite" {
  type Value = string | number | bigint | null | Uint8Array;
  export class DatabaseSync {
    constructor(filename: string);
    exec(sql: string): void;
    prepare(sql: string): {
      all(...args: Value[]): Record<string, Value>[];
      get(...args: Value[]): Record<string, Value> | undefined;
      run(...args: Value[]): {
        changes: number | bigint;
        lastInsertRowid: number | bigint;
      };
    };
  }
}
