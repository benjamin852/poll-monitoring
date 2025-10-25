import { ValidatorVotingMonitor } from './polling-monitor';
import { config } from './config';

function main() {
  const monitor = new ValidatorVotingMonitor(config);
  monitor.start();
}

main();

