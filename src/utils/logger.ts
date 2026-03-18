import pino from 'pino';
import { loadConfig } from '../config/index.js';

let _logger: pino.Logger | null = null;

export function createLogger(): pino.Logger {
  if (_logger) return _logger;

  const config = loadConfig();
  const isDev = config.NODE_ENV === 'development';

  _logger = pino({
    level: config.LOG_LEVEL,
    ...(isDev && {
      transport: {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'HH:MM:ss' },
      },
    }),
  });

  return _logger;
}

export function getLogger(): pino.Logger {
  if (!_logger) return createLogger();
  return _logger;
}
