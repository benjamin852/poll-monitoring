/**
 * Axelar Poll Monitor
 * 
 * Monitors poll failures and expirations in real-time by subscribing
 * to blockchain events via websocket connection to axelar-core.
 * 
 * Usage:
 *   npm run dev              # Development mode with ts-node
 *   npm run build && npm start  # Production mode
 */

import { PollMonitor } from './monitor';
import { config } from './config';

function main() {
  const monitor = new PollMonitor(config);
  monitor.start();
}

// Start monitoring
main();

