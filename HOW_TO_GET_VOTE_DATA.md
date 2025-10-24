# How to Get Actual Vote Data (Yes/No, Confirmation Details)

## The Problem

The `Voted` event only contains **metadata**:
```json
{
  "action": "vote",
  "module": "vote", 
  "poll": "2840597",
  "state": "POLL_STATE_COMPLETED",
  "voter": "axelar1ux3pef34nk48uhrr9gprxlvd7u5rahewmey7m0"
}
```

It does **NOT** contain:
- ❌ The actual vote content (yes/no, confirmation data, etc.)
- ❌ What the validator voted for
- ❌ Transaction details being confirmed

## Why?

The actual vote data is in the **transaction message** (`VoteRequest`), which contains a protobuf `Any` field with the vote content. This data is not emitted in events.

## Solutions

### Solution 1: Query Poll Results After Completion (Recommended)

Query the chain to see the poll results:

```bash
# Query poll details
axelard query vote poll <POLL_ID> --node https://axelar-rpc.polkachu.com:443 --output json

# Or for EVM polls
axelard query evm poll <POLL_ID> --node https://axelar-rpc.polkachu.com:443 --output json
```

This shows:
- ✅ What was voted (the result)
- ✅ Which validators voted for what
- ✅ Vote tallies
- ✅ Poll status

**Example response:**
```json
{
  "poll": {
    "id": "2840597",
    "voters": [...],
    "state": "COMPLETED",
    "result": {
      "tx_id": "0xabc123...",
      "amount": "1000000",
      "chain": "ethereum"
    },
    "tallies": [
      {
        "data": "...",
        "tally": "75000000000",
        "voters": ["axelar1...", "axelar1..."]
      }
    ]
  }
}
```

### Solution 2: Decode Raw Transaction Data

If you need real-time vote content, decode the transaction:

```bash
# Get the transaction (you'd need the tx hash from the websocket)
axelard query tx <TX_HASH> --node https://axelar-rpc.polkachu.com:443 --output json
```

The transaction contains:
```json
{
  "tx": {
    "body": {
      "messages": [
        {
          "@type": "/axelar.vote.v1beta1.VoteRequest",
          "sender": "axelar1...",
          "poll_id": "2840597",
          "vote": {
            "@type": "/axelar.evm.v1beta1.VoteConfirmDeposit",
            "tx_id": "0xabc123...",
            "amount": "1000000",
            "burner_address": "0x...",
            // ... actual vote content
          }
        }
      ]
    }
  }
}
```

### Solution 3: Add RPC Polling to Monitor

We could enhance the monitor to query poll results:

```typescript
// Pseudo-code
async function getPollResult(pollId: string) {
  const response = await fetch(
    `${rpcUrl}/abci_query?path="/axelar.vote.v1beta1.Query/Poll"&data=${encodeData({pollId})}`
  );
  return response.result;
}

// When poll completes
private async handlePollCompleted(attributes: Record<string, string>, blockHeight: string): Promise<void> {
  const pollId = attributes.poll_id;
  
  // Query the poll result
  const pollResult = await this.getPollResult(pollId);
  
  this.logger.info(`✅ Poll ${pollId} completed`);
  this.logger.info(`   Result: ${JSON.stringify(pollResult)}`);
  this.logger.info(`   Voters: ${pollResult.voters.join(', ')}`);
}
```

### Solution 4: Track Transaction Hashes

The websocket provides transaction hashes. We could:

1. Store the tx hash when a vote is seen
2. Query the full transaction later
3. Decode the vote content

```typescript
private handleVotedEvent(attributes: Record<string, string>, txHash: string): void {
  // Store tx hash
  this.voteTxHashes.set(attributes.poll, txHash);
  
  // Later, query the transaction
  const txData = await this.queryTx(txHash);
  const voteContent = this.decodeVoteFromTx(txData);
  
  this.logger.info(`Vote content: ${JSON.stringify(voteContent)}`);
}
```

## What the Current Monitor Provides

The validator monitor focuses on **participation tracking**, not vote content:

✅ **Who voted**: Track which validators submitted votes
✅ **When voted**: Block height and timestamp  
✅ **Poll tracking**: Active polls and their states
✅ **Missed votes**: Identify validators who didn't vote
✅ **Statistics**: Participation rates per validator

❌ **Vote content**: Not available in events (requires additional queries)

## Recommended Approach

For most monitoring use cases:

### Use the validator monitor for:
- Tracking validator participation
- Alerting on missed votes
- Monitoring validator health
- Network-wide statistics

### Query the chain directly for:
- Actual vote content
- Poll results
- Transaction details
- Vote tallies

## Example: Complete Monitoring Flow

```typescript
// 1. Monitor detects vote
✅ Vote recorded - Validator: axelar1abc..., Poll: 2840597, Block: 5678901

// 2. Monitor detects completion
✅ Poll 2840597 completed - 45 validators voted

// 3. Query chain for results (manual or automated)
$ axelard query vote poll 2840597 --output json
{
  "result": {
    "tx_id": "0xabc123...",
    "confirmed": true,
    ...
  }
}

// 4. Now you know:
// - Who voted (from monitor)
// - What was voted (from query)
// - When it completed (from monitor)
```

## Future Enhancement Options

If you need real-time vote content in the monitor, here are the options:

### Option A: Add RPC Client
```typescript
import { AxelarQueryClient } from '@axelar-network/axelarjs-sdk';

const client = await AxelarQueryClient.connect(rpcUrl);
const poll = await client.vote.poll({ pollId });
```

### Option B: Decode Transactions
```typescript
import { Registry } from '@cosmjs/proto-signing';
import { decodeTxRaw } from '@cosmjs/proto-signing';

const txBytes = Buffer.from(txResult.tx, 'base64');
const tx = decodeTxRaw(txBytes);
const voteMsg = tx.body.messages[0]; // VoteRequest
```

### Option C: Subscribe to Additional Events
Some modules may emit additional events with vote details. Check module-specific events:
```typescript
// Subscribe to module-specific events
params: { 
  query: "tm.event='Tx' AND axelar.evm.v1beta1.ConfirmDeposit.tx_id EXISTS"
}
```

## Summary

**Current State:**
- Events only contain metadata (voter, poll, state)
- Actual vote content requires querying the chain or decoding transactions

**Recommended:**
- Use the monitor for **participation tracking**
- Query the chain for **vote content** when needed
- Consider adding RPC queries if real-time vote content is critical

**For Your Use Case:**
If you need to know "did validator X vote correctly?", you need to:
1. Wait for poll to complete (monitor tells you this)
2. Query the poll result (chain query)
3. Check if validator's vote matched the result

