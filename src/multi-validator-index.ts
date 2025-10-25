/**
 * Multi Validator Monitor Entry Point
 * 
 * Monitor multiple validators' voting behavior
 * 
 * Usage:
 *   VALIDATOR_ADDRESSES="addr1,addr2,addr3" npm run dev:multi
 *   
 */

import { MultiValidatorMonitor } from './multi-validator-monitor';
import { config } from './config';
import * as fs from 'fs';

function main() {
  let validatorAddresses: string[] = [];
  
  // Option 1: Comma-separated list
  if (process.env.VALIDATOR_ADDRESSES) {
    validatorAddresses = process.env.VALIDATOR_ADDRESSES
      .split(',')
      .map(addr => addr.trim())
      .filter(addr => addr.length > 0);
  }
  
  // Option 2: File with one address per line
  else if (process.env.VALIDATOR_FILE) {
    try {
      const content = fs.readFileSync(process.env.VALIDATOR_FILE, 'utf-8');
      validatorAddresses = content
        .split('\n')
        .map(addr => addr.trim())
        .filter(addr => addr.length > 0 && !addr.startsWith('#'));
    } catch (error) {
      console.error(`❌ Error reading validator file: ${error}`);
      process.exit(1);
    }
  }
  
  if (validatorAddresses.length === 0) {
    console.error('❌ Error: No validator addresses provided');
    process.exit(1);
  }
  
  console.log(`\n📋 Monitoring ${validatorAddresses.length} validator(s):`);
  validatorAddresses.forEach((addr, i) => {
    console.log(`  ${i + 1}. ${addr.substring(0, 30)}...`);
  });
  console.log('');
  
  const monitor = new MultiValidatorMonitor(config, validatorAddresses);
  monitor.start();
}

main();

