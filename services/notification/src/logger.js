import pino from 'pino';
import { config } from './config.js';

export const logger = pino({ name: 'notification', level: config.logLevel });
