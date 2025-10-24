# Validator Voting Monitor

## Overview

The Validator Voting Monitor tracks validator participation in Axelar polls on a per-validator basis. It identifies which validators are voting correctly and which are missing votes.

## How It Works

### Event Tracking

The monitor subscribes to these blockchain events:

1. **`axelar.vote.v1beta1.Voted`** - Emitted when a validator votes on a poll
   - Captures: validator address, poll ID, vote state, module
   - Used to track which validators are actively participating

2. **`axelar.evm.v1beta1.PollCompleted`** - Poll successfully completed
   - Shows total validator participation on successful polls

3. **`axelar.evm.v1beta1.PollFailed`** - Poll failed to reach consensus
   - Identifies validators who voted vs. those who didn't
   - Critical for tracking missed votes

4. **`axelar.evm.v1beta1.PollExpired`** - Poll expired before completion
   - Identifies validators who missed the voting window
   - Important for participation tracking

### Validator Statistics

For each validator, the monitor tracks:

- **Total Votes**: Number of polls the validator voted on
- **Missed Votes**: Number of polls the validator didn't vote on
- **Participation Rate**: Percentage of votes cast vs. opportunities
- **Last Vote Time**: When the validator last voted
- **Polls Voted**: List of poll IDs voted on
- **Polls Missed**: List of poll IDs missed

### Status Indicators

- 🟢 **Green**: 0 missed votes - Excellent performance
- 🟡 **Yellow**: 1-5 missed votes - Good with minor issues
- 🔴 **Red**: 6+ missed votes - Needs attention

## Quick Start

### Run the Validator Monitor Only

```bash
# Development mode
npm run dev:validator

# Production mode
npm run build && npm run start:validator
```

### Run Both Monitors

```bash
# Development mode
npm run dev:combined

# Production mode
npm run build && npm run start:combined
```

## Output Examples

### When Validators Vote

```
✅ Vote recorded - Validator: axelarvaloper1abc...def123, Poll: ethereum-1234, State: Pending, Block: 5678901
✅ Vote recorded - Validator: axelarvaloper1xyz...789ghi, Poll: ethereum-1234, State: Completed, Block: 5678902
```

### When a Poll Fails

```
🚨 Poll ethereum-5678 FAILED - Only 5 validators voted (Block: 5679000)
   Validators who voted: axelarvaloper1abc...def123, axelarvaloper1xyz...789ghi, axelarvaloper1zzz...999xyz
⚠️  Validators who did NOT vote on poll ethereum-5678: axelarvaloper1bad...actor1, axelarvaloper1slow...actor2, axelarvaloper1miss...actor3
```

### Periodic Statistics (Every 5 Minutes)

```
============================================================
📊 Validator Voting Statistics
============================================================
🟢 axelarvaloper1abc...def123
   Total Votes: 45 | Missed: 0 | Participation: 100.0%
   Last vote: 2 minutes ago

🟡 axelarvaloper1xyz...789ghi
   Total Votes: 38 | Missed: 7 | Participation: 84.4%
   Last vote: 15 minutes ago

🔴 axelarvaloper1bad...actor1
   Total Votes: 12 | Missed: 33 | Participation: 26.7%
   Last vote: 120 minutes ago

📈 Summary:
   Total validators tracked: 45
   Active polls: 3
   Total votes recorded: 1250
   Total votes missed: 185
============================================================
```

## Use Cases

### 1. Validator Monitoring

Track your own validator's performance:
- Are you voting on all polls?
- What's your participation rate?
- When was your last vote?

### 2. Network Health Monitoring

Monitor the entire network:
- How many validators are actively voting?
- Which validators are consistently missing votes?
- Is there a pattern to missed votes?

### 3. Alerting and Notifications

Identify problems quickly:
- Get alerted when your validator misses votes
- Track validators with low participation rates
- Monitor validator downtime

### 4. Historical Analysis

Review validator behavior:
- Which polls did specific validators miss?
- What's the participation trend over time?
- Are certain validators more reliable than others?

## Advanced Features

### Programmatic Access

The monitor exposes methods for programmatic access:

```typescript
// Get stats for a specific validator
const stats = monitor.getValidatorStats('axelarvaloper1abc...def123');
console.log(stats.totalVotes, stats.missedVotes);

// Get all validator stats
const allStats = monitor.getAllStats();

// Print detailed report for a validator
monitor.printValidatorReport('axelarvaloper1abc...def123');
```

### Custom Reporting Interval

The default reporting interval is 5 minutes. To customize, edit `validator-monitor.ts`:

```typescript
// Change from 300000 (5 min) to 60000 (1 min)
setInterval(() => {
  this.printStatistics();
}, 60000); // 1 minute
```

### Log File Location

Logs are written to `~/axelar_poll_monitor_validators.log` by default.

Change it via environment variable:
```bash
export LOG_FILE="/var/log/axelar_validators.log"
npm run start:validator
```

## Limitations and Considerations

### Validator Discovery

The monitor learns about validators as they vote. This means:
- Validators who never vote won't appear in statistics
- Initial statistics may be incomplete
- Over time, the validator set becomes more complete

### Poll Eligibility

The monitor doesn't have direct access to which validators should be voting on each poll. It infers missed votes by:
- Tracking all known validators
- Assuming all known validators should vote on all polls
- Marking non-voters when a poll fails or expires

This may result in false positives if:
- A validator wasn't eligible for a specific poll
- A validator joined/left the set during a poll

### State Synchronization

If the monitor starts mid-poll, it won't know about:
- Votes that happened before it started
- Polls that were created before it started

This affects the accuracy of the first few reports. Statistics become more accurate over time.

## Troubleshooting

### No Data Appearing

**Problem**: The monitor is running but shows no validator data.

**Solutions**:
1. Verify websocket connection is established
2. Check if any polls are active on the network
3. Wait a few minutes for votes to occur
4. Verify you're connected to the correct RPC endpoint

### Inaccurate Statistics

**Problem**: Statistics seem incorrect.

**Solutions**:
1. Restart the monitor to clear state
2. Let it run longer to build a more complete validator set
3. Check if validators have actually been voting (low network activity)

### High Missed Vote Counts

**Problem**: All validators show high missed votes.

**Solutions**:
1. This may indicate low poll activity
2. Check if the monitor started recently (needs time to learn)
3. Verify the network is healthy and creating polls

## Files Created

- `src/validator-monitor.ts` - Main validator monitoring class
- `src/validator-index.ts` - Entry point for validator monitor
- `src/combined-index.ts` - Entry point for running both monitors
- `VALIDATOR_MONITOR.md` - This documentation

## API Reference

### ValidatorVotingMonitor

#### Methods

- `start()` - Start the monitor
- `getValidatorStats(validator: string)` - Get stats for a specific validator
- `getAllStats()` - Get stats for all validators
- `printValidatorReport(validator: string)` - Print detailed report for a validator
- `printStatistics()` - Print summary statistics for all validators

#### Events Subscribed

- `tm.event='Tx' AND axelar.vote.v1beta1.Voted.poll EXISTS`
- `tm.event='Tx' AND axelar.evm.v1beta1.PollFailed.poll_id EXISTS`
- `tm.event='Tx' AND axelar.evm.v1beta1.PollExpired.poll_id EXISTS`
- `tm.event='Tx' AND axelar.evm.v1beta1.PollCompleted.poll_id EXISTS`

## Future Enhancements

Potential improvements:
- Query validator set from chain state
- Track vote timing (early vs. late votes)
- Calculate validator uptime percentage
- Export statistics to Prometheus/Grafana
- Add webhook notifications for specific validators
- Track voting patterns by chain
- Historical data persistence (database)

