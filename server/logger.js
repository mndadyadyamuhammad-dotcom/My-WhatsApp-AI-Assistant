const levels = { info: 'INFO', warn: 'WARN', error: 'ERROR' };

function write(level, message, extra) {
  const line = `[${new Date().toISOString()}] ${levels[level] || 'INFO'} ${message}`;
  const target = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  if (extra) target(line, extra);
  else target(line);
}

export const logger = {
  info: (message, extra) => write('info', message, extra),
  warn: (message, extra) => write('warn', message, extra),
  error: (message, extra) => write('error', message, extra),
};
