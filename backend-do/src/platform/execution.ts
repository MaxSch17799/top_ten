/** Serialize operations without nesting a second Durable Object concurrency gate. */
export class SerialExecutor {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation);
    this.tail = result.catch(() => undefined);
    return result;
  }
}

const socketExecutors = new WeakMap<DurableObjectState, <T>(operation: () => Promise<T>) => Promise<T>>();
export function registerSocketExecutor(ctx: DurableObjectState, execute: <T>(operation: () => Promise<T>) => Promise<T>) { socketExecutors.set(ctx, execute); }
export function serializeSocket<T>(ctx: DurableObjectState, operation: () => Promise<T>): Promise<T> {
  return socketExecutors.get(ctx)?.(operation) ?? operation();
}
