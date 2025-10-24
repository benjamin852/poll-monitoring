/**
 * Axelar Validator Voting Monitor Entry Point
 * 
 * Monitors validator voting behavior in real-time by subscribing
 * to blockchain events via websocket connection to axelar-core.
 * 
 * Usage:
 *   npm run dev:validator              # Development mode with ts-node
 *   npm run build && npm run start:validator  # Production mode
 */

import { ValidatorVotingMonitor } from './validator-monitor';
import { config } from './config';

function main() {
  // Enable debug mode with DEBUG=true environment variable
  const debugMode = process.env.DEBUG === 'true';
  
  if (debugMode) {
    console.log('🐛 Debug mode enabled - will log all event attributes');
  }
  
  const monitor = new ValidatorVotingMonitor(config, debugMode);
  monitor.start();
}

// Start monitoring
main();

