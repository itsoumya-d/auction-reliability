export interface Database {
  query<T>(text: string, params?: unknown[]): Promise<T[]>;
}

export class InMemoryDatabase implements Database {
  async query<T>(_text: string, _params: unknown[] = []): Promise<T[]> {
    return [] as T[];
  }
}
