/**
 * Single Validator Monitor Entry Point
 * 
 * Monitor a specific validator's voting behavior
 * 
 * Usage:
 *   VALIDATOR_ADDRESS=axelar1... npm run dev:single
 */

import { SingleValidatorMonitor } from './single-validator-monitor';
import { config } from './config';

function main() {
  const validatorAddress = process.env.VALIDATOR_ADDRESS;
  
  if (!validatorAddress) {
    console.error('❌ Error: VALIDATOR_ADDRESS environment variable is required');
    console.log('\nUsage:');
    console.log('  VALIDATOR_ADDRESS=axelar1your... npm run dev:single');
    console.log('  VALIDATOR_ADDRESS=axelar1your... npm run start:single');
    process.exit(1);
  }
  
  const monitor = new SingleValidatorMonitor(config, validatorAddress);
  monitor.start();
}

main();

