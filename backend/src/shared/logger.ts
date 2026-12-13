const priorities = { debug: 10, info: 20, warn: 30, error: 40 };

type LogLevel = keyof typeof priorities;
type LogFields = Record<string, string | number | boolean>;

export function createLogger(minimumLevel: LogLevel = 'info') {
  return (level: LogLevel, event: string, fields: LogFields = {}) => {
    if (priorities[level] < priorities[minimumLevel]) return;

    const stream =
      level === 'error' || level === 'warn' ? process.stderr : process.stdout;
    stream.write(
      JSON.stringify({
        ...fields,
        time: new Date().toISOString(),
        level,
        event,
      }) + '\n',
    );
  };
}

export type Logger = ReturnType<typeof createLogger>;
