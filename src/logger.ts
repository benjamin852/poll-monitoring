/**
 * Logging utilities
 */

import * as fs from 'fs';
import * as path from 'path';

export class Logger {
  private logFile: string;

  constructor(logFile: string) {
    this.logFile = path.resolve(logFile);
  }

  private getTimestamp(): string {
    return new Date().toISOString().replace('T', ' ').substring(0, 19);
  }

  private write(level: string, message: string): void {
    const logMessage = `[${this.getTimestamp()}] [${level}] ${message}`;
    console.log(logMessage);
    
    try {
      fs.appendFileSync(this.logFile, logMessage + '\n');
    } catch (error) {
      console.error(`Failed to write to log file: ${error}`);
    }
  }

  info(message: string): void {
    this.write('INFO', message);
  }

  warn(message: string): void {
    this.write('WARN', message);
  }

  error(message: string): void {
    this.write('ERROR', message);
  }

  alert(message: string): void {
    this.write('🚨 ALERT', message);
    // Add custom alerting logic here
  }

  success(message: string): void {
    this.write('✅', message);
  }
}

