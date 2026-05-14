declare module 'bcryptjs' {
  const bcrypt: {
    hash(value: string, rounds: number): Promise<string>;
    compare(value: string, hashed: string): Promise<boolean>;
  };
  export default bcrypt;
}

declare module 'pg' {
  export class Pool {
    constructor(config?: Record<string, unknown>);
    query<T = Record<string, unknown>>(
      text: string,
      params?: Array<string | number | boolean | null>
    ): Promise<{ rows: T[] }>;
  }
}
