/**
 * Combined Axelar Monitor Entry Point
 * 
 * Runs both the poll monitor and validator voting monitor simultaneously
 * 
 * Usage:
 *   npm run dev:combined              # Development mode with ts-node
 *   npm run build && npm run start:combined  # Production mode
 */

import { PollMonitor } from './monitor';
import { ValidatorVotingMonitor } from './validator-monitor';
import { config } from './config';

function main() {
  console.log('🚀 Starting Combined Axelar Monitors...\n');
  
  // Enable debug mode with DEBUG=true environment variable
  const debugMode = process.env.DEBUG === 'true';
  
  if (debugMode) {
    console.log('🐛 Debug mode enabled - will log all event attributes\n');
  }
  
  // Start poll monitor
  const pollMonitor = new PollMonitor(config);
  pollMonitor.start();
  
  // Start validator voting monitor
  const validatorMonitor = new ValidatorVotingMonitor(config, debugMode);
  validatorMonitor.start();
  
  console.log('✅ Both monitors started successfully\n');
}

// Start monitoring
main();

