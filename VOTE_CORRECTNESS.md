# Vote Correctness Tracking

## Overview

The validator monitor now tracks **vote correctness** - whether validators are voting for the winning consensus or voting incorrectly.

## How It Works

### 1. Monitor Detects Votes
When validators vote, the monitor tracks:
- Who voted (validator address)
- Which poll (poll ID)
- When they voted (block height)

### 2. Poll Completes
When a poll completes, the monitor:
1. Waits 2 seconds for the chain to finalize
2. Queries the poll results from the LCD/REST API
3. Retrieves the vote tallies

### 3. Analyze Vote Tallies
The monitor:
- Identifies the winning vote (highest tally)
- Extracts which validators voted for each option
- Categorizes validators as voting correctly or incorrectly

### 4. Update Statistics
For each validator:
- **Correct votes** incremented if they voted with the winning consensus
- **Incorrect votes** incremented if they voted differently
- **Alerts** triggered for incorrect votes

## What You'll See

### When a Poll Completes

```
✅ Poll ethereum-1234 completed - 45 validators voted (Block: 5678910)
🔍 Checking vote correctness for poll ethereum-1234...
📡 Querying poll ethereum-1234 from https://axelar-lcd.example.com:1317...
📊 Poll ethereum-1234 analysis:
   State: COMPLETED
   Total vote options: 2
   ✅ Correct votes: 43 validators
   ❌ Incorrect votes: 2 validators
   Validators who voted incorrectly: axelarvaloper1bad...actor1, axelarvaloper1xyz...789ghi
🚨 Validator axelarvaloper1bad...actor1 voted INCORRECTLY on poll ethereum-1234
🚨 Validator axelarvaloper1xyz...789ghi voted INCORRECTLY on poll ethereum-1234
✅ Vote correctness check completed for poll ethereum-1234
```

### In Periodic Statistics

```
============================================================
📊 Validator Voting Statistics
============================================================
🟢 axelarvaloper1abc...def123
   Votes: 45 (✅ 45 correct, ❌ 0 incorrect) | Missed: 0
   Participation: 100.0% | Correctness: 100.0%
   Last vote: 2 minutes ago

🟡 axelarvaloper1xyz...789ghi
   Votes: 38 (✅ 36 correct, ❌ 2 incorrect) | Missed: 7
   Participation: 84.4% | Correctness: 94.7%
   Last vote: 15 minutes ago
   ⚠️  2 incorrect votes detected!

📈 Summary:
   Total validators tracked: 45
   Active polls: 3
   Total votes recorded: 1250 (✅ 1200 correct, ❌ 50 incorrect)
   Total votes missed: 185
   Network correctness rate: 96.0%
============================================================
```

## API Endpoints Used

The monitor queries the Axelar LCD/REST API:

```
GET https://<rpc-url>:1317/axelar/vote/v1beta1/polls/{poll_id}
```

This returns:
```json
{
  "poll": {
    "id": "ethereum-1234",
    "state": "COMPLETED",
    "tallied_votes": [
      {
        "data": "<vote_option_A>",
        "tally": "75000000000",
        "is_voter_late": {
          "axelarvaloper1abc...": false,
          "axelarvaloper1xyz...": false
        }
      },
      {
        "data": "<vote_option_B>",
        "tally": "5000000000",
        "is_voter_late": {
          "axelarvaloper1bad...": false
        }
      }
    ]
  }
}
```

## Configuration

### RPC/LCD Endpoint

The monitor automatically converts your websocket URL to an LCD endpoint:
- `wss://axelar-rpc.polkachu.com:443/websocket` → `https://axelar-rpc.polkachu.com:1317`

If the default port conversion doesn't work, you may need to configure your RPC endpoint.

### Timing

- **Delay**: 2 seconds after poll completion before querying (allows chain to finalize)
- **Retry**: Currently no retry on failure (conservative: marks as correct if query fails)

## Error Handling

The monitor uses a **conservative approach** for errors:

### Query Fails
If the API query fails:
- Logs a warning
- Marks all voters as **correct** (benefit of the doubt)
- Continues monitoring

### No Tallies Found
If poll has no tally data:
- Logs a warning
- Marks all voters as **correct**
- Continues monitoring

### Parse Errors
If response parsing fails:
- Logs an error
- Marks all voters as **correct**
- Continues monitoring

This ensures the monitor doesn't falsely accuse validators of voting incorrectly due to technical issues.

## Use Cases

### 1. Validator Operator Self-Monitoring
Monitor your own validator's correctness:
```bash
npm run dev:validator
# Watch for alerts about your validator voting incorrectly
```

### 2. Network Health Monitoring
Track overall network correctness:
- What's the network-wide correctness rate?
- Are validators consistently voting correctly?
- Is there a pattern to incorrect votes?

### 3. Validator Performance Analysis
Compare validators:
- Which validators have 100% correctness?
- Which validators frequently vote incorrectly?
- Correlation between missed votes and incorrect votes?

### 4. Alerting and Compliance
Set up alerts for:
- Your validator voting incorrectly
- Network correctness dropping below threshold
- Specific validators with concerning patterns

## Limitations

### 1. Voting Power Not Considered
Currently treats all validators equally. A validator with 1% voting power counts the same as one with 10%.

### 2. Binary Correctness
A vote is either correct or incorrect. Doesn't consider:
- How far off the vote was
- Whether it was a minority consensus vote
- Late votes vs on-time votes

### 3. LCD API Dependency
Requires LCD/REST API access. If the API is down or unavailable, correctness checking won't work.

### 4. Poll Type Agnostic
Treats all poll types the same. Different poll types might have different correctness criteria.

## Future Enhancements

Potential improvements:

### Voting Power Weighting
```typescript
const correctVotingPower = correctVoters.reduce((sum, v) => 
  sum + getVotingPower(v), 0
);
```

### Correctness Severity
- Minor deviation: 🟡 Yellow
- Major deviation: 🔴 Red
- Opposite vote: 🔴🔴 Critical

### Historical Tracking
- Store correctness data in database
- Generate historical reports
- Trend analysis

### Custom Thresholds
```typescript
// Alert if correctness drops below 95%
if (stats.correctnessRate < 0.95) {
  sendAlert(validator, stats);
}
```

## Technical Details

### Vote Comparison
The monitor identifies the "correct" vote as:
1. The tally with the highest voting power
2. If tied, the first tally (conservative)

### Validator Matching
Validators are matched by their operator address in the `is_voter_late` map of each tally.

### State Updates
Statistics are updated atomically when vote correctness is determined.

## Troubleshooting

### No Correctness Data Showing
**Problem**: All votes show as "N/A" for correctness.

**Solutions**:
1. Check LCD API is accessible: `curl https://<lcd-url>:1317/`
2. Verify port is correct (usually 1317)
3. Check logs for query errors
4. Try a different RPC endpoint

### All Votes Marked as Correct
**Problem**: Even bad validators show 100% correctness.

**Solutions**:
1. Check if polls are actually completing
2. Verify LCD API returns tally data
3. Enable debug mode: `DEBUG=true npm run dev:validator`
4. Check for query errors in logs

### False Positives
**Problem**: Good validators showing as voting incorrectly.

**Solutions**:
1. Verify the tally parsing logic is correct for your chain version
2. Check the poll type - some polls have different semantics
3. Report the issue with poll ID and logs

## Summary

The vote correctness feature:
- ✅ Queries chain for poll results after completion
- ✅ Identifies winning consensus
- ✅ Tracks which validators voted correctly/incorrectly
- ✅ Provides per-validator correctness rates
- ✅ Alerts on incorrect votes
- ✅ Uses conservative error handling
- ⏱️ Has a small delay (2 seconds) after poll completion

This gives you **complete visibility** into not just whether validators are voting, but whether they're voting **correctly**!

