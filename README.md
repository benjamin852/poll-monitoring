# Axelar Monitoring Suite

Real-time monitoring for Axelar polls and validator voting behavior using **only axelar-core** (no Axelarscan).

## Features

### Poll Monitor
- ✅ **Instant alerts on poll failures**
- ✅ **Detects expired polls**
- ✅ Logs poll completions
- ✅ Monitors all EVM chains (Ethereum, Polygon, Avalanche, etc.)

### Validator Voting Monitor (NEW)
- ✅ **Track validator voting participation per poll**
- ✅ **Identify validators who miss votes**
- ✅ **Track vote correctness** - detects if validators vote correctly or incorrectly
- ✅ **Query chain for poll results** - verifies votes against winning consensus
- ✅ **Per-validator statistics and performance metrics**
- ✅ **Automatic detection of non-voting validators**
- ✅ **Alert on incorrect votes** - highlights validators voting wrong
- ✅ **Periodic reporting on validator behavior**

### General
- ✅ WebSocket connection directly to axelar-core
- ✅ Automatic reconnection with backoff
- ✅ TypeScript with full type safety
- ✅ Extensible alerting (Slack, email, etc.)
- ✅ No dependency on Axelarscan

## Installation

```bash
cd poll-monitor
npm install
```

## Usage

### Poll Monitor (Original)

Monitor poll failures, expirations, and completions:

```bash
# Development
npm run dev

# Production
npm run build && npm start
```

### Validator Voting Monitor (NEW)

Monitor which validators are voting on polls:

```bash
# Development
npm run dev:validator

# Production
npm run build && npm run start:validator
```

### Combined Mode

Run both monitors simultaneously:

```bash
# Development
npm run dev:combined

# Production
npm run build && npm run start:combined
```

### Background Service

```bash
# Using nohup for poll monitor
nohup npm start >> ~/axelar_monitor.log 2>&1 &

# Using nohup for validator monitor
nohup npm run start:validator >> ~/axelar_validator_monitor.log 2>&1 &

# Using nohup for both
nohup npm run start:combined >> ~/axelar_combined_monitor.log 2>&1 &

# Or using PM2
npm install -g pm2
pm2 start dist/index.js --name axelar-poll-monitor
pm2 start dist/validator-index.js --name axelar-validator-monitor
# or
pm2 start dist/combined-index.js --name axelar-combined-monitor
pm2 save
```

## Configuration

### Environment Variables

```bash
# Set custom WebSocket URL
export AXELAR_WS_URL="wss://your-node:443/websocket"

# Set custom log file
export LOG_FILE="/var/log/axelar_poll_monitor.log"

# Add Slack webhook for alerts
export ALERT_WEBHOOK="https://hooks.slack.com/services/YOUR/WEBHOOK"

# Add email for alerts
export ALERT_EMAIL="alerts@example.com"
```

### Alternative RPC Endpoints

Edit `src/config.ts` to use different endpoints:
- `wss://axelar-rpc.polkachu.com:443/websocket` (default)
- `wss://rpc-axelar.imperator.co:443/websocket`
- `wss://axelar-rpc.quickapi.com:443/websocket`

## What It Monitors

### Poll Monitor Events

| Event | What It Means | Alert Level |
|-------|---------------|-------------|
| `PollFailed` | Validators couldn't reach consensus | 🚨 CRITICAL |
| `PollExpired` | Poll timed out | 🚨 CRITICAL |
| `PollCompleted` | Poll succeeded normally | ✅ INFO |
| `NoEventsConfirmed` | Validators voted "no events" | ℹ️ INFO |
| `ConfirmGatewayTxsStarted` | New poll created | ℹ️ INFO |

### Validator Voting Monitor Events

| Event | What It Means | Alert Level |
|-------|---------------|-------------|
| `Voted` | A validator submitted their vote on a poll | ✅ INFO |
| `PollFailed` (with voting data) | Shows which validators voted vs. missed | 🚨 CRITICAL |
| `PollExpired` (with voting data) | Shows which validators voted vs. missed | 🚨 CRITICAL |
| `PollCompleted` (with voting data) | Shows validator participation | ✅ INFO |

### Validator Statistics

The validator monitor tracks:
- **Total votes** per validator
- **Correct votes** - votes that matched the winning consensus
- **Incorrect votes** - votes that didn't match the consensus  
- **Missed votes** per validator
- **Participation rate** (votes / total opportunities)
- **Vote correctness rate** (correct votes / total votes)
- **Last vote timestamp**
- **Poll IDs** for voted, missed, and incorrectly voted polls
- **Automatic periodic reporting** (every 5 minutes)
- **Real-time alerts** when validators vote incorrectly

Example output:
```
🟢 axelarvaloper1abc...def123
   Votes: 45 (✅ 45 correct, ❌ 0 incorrect) | Missed: 0
   Participation: 100.0% | Correctness: 100.0%
   Last vote: 2 minutes ago

🟡 axelarvaloper1xyz...789ghi
   Votes: 38 (✅ 36 correct, ❌ 2 incorrect) | Missed: 7
   Participation: 84.4% | Correctness: 94.7%
   Last vote: 15 minutes ago
   ⚠️  2 incorrect votes detected!

🔴 axelarvaloper1bad...actor1
   Votes: 12 (✅ 5 correct, ❌ 7 incorrect) | Missed: 33
   Participation: 26.7% | Correctness: 41.7%
   Last vote: 120 minutes ago
   ⚠️  7 incorrect votes detected!
```

## Adding Alerts

### Slack

Edit `src/monitor.ts`, line ~87:

```typescript
private sendAlert(alertType: string, data: Record<string, string>): void {
  if (this.config.alertWebhook) {
    fetch(this.config.alertWebhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `🚨 Axelar Alert: ${alertType}`,
        attachments: [{
          fields: Object.entries(data).map(([key, value]) => ({
            title: key,
            value: value,
            short: true
          }))
        }]
      })
    });
  }
}
```

### Email

Install nodemailer:
```bash
npm install nodemailer @types/nodemailer
```

Then in `src/monitor.ts`:
```typescript
import nodemailer from 'nodemailer';

private async sendEmailAlert(subject: string, message: string): Promise<void> {
  const transporter = nodemailer.createTransport({
    // Your email config
  });
  
  await transporter.sendMail({
    from: 'axelar-monitor@example.com',
    to: this.config.alertEmail,
    subject: subject,
    text: message
  });
}
```

## Logs

Logs are written to separate files by default:
- Poll monitor: `~/axelar_poll_monitor.log`
- Validator monitor: `~/axelar_poll_monitor_validators.log`

```bash
# View poll monitor logs
tail -f ~/axelar_poll_monitor.log

# View validator monitor logs
tail -f ~/axelar_poll_monitor_validators.log

# Search for alerts
grep "ALERT" ~/axelar_poll_monitor.log

# Search for missed votes
grep "did NOT vote" ~/axelar_poll_monitor_validators.log

# View validator statistics
grep "Validator Voting Statistics" -A 50 ~/axelar_poll_monitor_validators.log
```

## Architecture

```
┌─────────────────────────────────┐
│      Axelar Blockchain          │
│        (axelar-core)            │
└────────────┬────────────────────┘
             │
             │ Websocket (wss://...)
             │
             ├──────────────────────────┐
             │                          │
             ▼                          ▼
┌────────────────────────┐  ┌─────────────────────────┐
│   Poll Monitor (TS)    │  │  Validator Monitor (TS) │
│                        │  │                         │
│ - Poll failures        │  │ - Vote tracking         │
│ - Poll expirations     │  │ - Participation stats   │
│ - Poll completions     │  │ - Missed vote detection │
└───────────┬────────────┘  └────────────┬────────────┘
            │                            │
            ├──> Logs (file)             ├──> Logs (file)
            ├──> Slack (webhook)         ├──> Statistics reports
            └──> Email (SMTP)            └──> Per-validator metrics
```

## Why TypeScript?

- Type safety for event structures
- Better async/await handling
- Easier to extend and maintain
- Good ecosystem for webhooks/APIs
- Can reuse Axelar's proto types

## Troubleshooting

### Connection Issues

If websocket connection fails, try alternative RPC endpoints in `src/config.ts`.

### No Events Received

This is normal if there are no recent poll failures. Polls complete successfully most of the time.

### Want to Test?

The monitor will log all poll-related events. You should see `PollCompleted` events regularly if validators are active.

## Usage Examples

### Validator Monitor Examples

**Starting the validator monitor:**
```bash
npm run dev:validator
```

**Sample output when validators vote:**
```
✅ Vote recorded - Validator: axelarvaloper1abc...def123, Poll: ethereum-1234, State: Pending, Block: 5678901
✅ Vote recorded - Validator: axelarvaloper1xyz...789ghi, Poll: ethereum-1234, State: Pending, Block: 5678902
✅ Poll ethereum-1234 completed - 15 validators voted (Block: 5678910)
```

**When a poll fails:**
```
🚨 Poll ethereum-5678 FAILED - Only 5 validators voted (Block: 5679000)
   Validators who voted: axelarvaloper1abc...def123, axelarvaloper1xyz...789ghi, ...
⚠️  Validators who did NOT vote on poll ethereum-5678: axelarvaloper1bad...actor1, axelarvaloper1slow...actor2, ...
```

**Periodic statistics report (every 5 minutes):**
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

## Data Source

**100% axelar-core** - no external APIs or indexers used.
Events come directly from the blockchain as they're emitted.

