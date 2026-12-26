// Draft saves go to the server one at a time, in the order they were made. Two
// in flight together can arrive the wrong way round, and the server keeps
// whichever landed last.

export function saveQueue() {
  let latest = 0;
  let tail: Promise<unknown> = Promise.resolve();
  const chain = <T>(task: () => T | Promise<T>): Promise<T> => {
    const run = tail.then(task);
    tail = run.catch(() => {});
    return run;
  };
  return {
    // Skipped (resolves undefined) if something newer arrives before its turn.
    push<T>(send: () => Promise<T>): Promise<T | undefined> {
      const mine = ++latest;
      return chain(() => (mine === latest ? send() : undefined));
    },
    // Drops whatever is waiting.
    cancel(): void {
      latest++;
    },
    // Drops whatever is waiting, then runs once the save in flight has landed.
    after<T>(task: () => Promise<T>): Promise<T> {
      latest++;
      return chain(task);
    },
  };
}
