# VoteEvents Monitor

## Overview

The single validator monitor tracks **VoteEvents** and determines Yes/No votes based on whether the `events` array is empty or contains data.

**Vote Logic:**
- ✅ **Yes** = `events` array has 1 or more events
- ❌ **No** = `events` array is empty `[]`

## How It Works

When a validator votes, the monitor:

1. **Detects the vote** via WebSocket subscription to `axelar.vote.v1beta1.Voted` events
2. **Fetches transaction details** from the LCD endpoint (`https://lcd-axelar.imperator.co`)
3. **Decodes the VoteEvents** by parsing the transaction structure:
   - Looks for `/axelar.reward.v1beta1.RefundMsgRequest` wrapper
   - Extracts the inner `/axelar.vote.v1beta1.VoteRequest` message
   - Checks if the vote is `/axelar.evm.v1beta1.VoteEvents`
   - Counts the `events` array length
4. **Determines Yes/No**:
   - `events.length > 0` → **Yes** (validator found events to confirm)
   - `events.length === 0` → **No** (validator found no events)

## Example Output

```
[2025-10-23 19:48:23] [✅] ✅ Vote #1 - Yes - Poll: 2854938
[2025-10-23 19:48:23] [INFO]    Chain: base | Events: 1
[2025-10-23 19:48:23] [INFO]    Block: 20477270 | TX: https://axelarscan.io/tx/66448A57...

[2025-10-23 19:49:30] [✅] ❌ Vote #2 - No - Poll: 2854939
[2025-10-23 19:49:30] [INFO]    Chain: ethereum | Events: 0
[2025-10-23 19:49:30] [INFO]    Block: 20477271 | TX: https://axelarscan.io/tx/...
```

## Summary Report

The periodic summary (every 60 seconds) shows:

```
============================================================
📊 Validator Vote Summary
   axelar1rctty0r4wyuswrtlzl63tjrchmwqevf7xzceal
============================================================
Total votes: 10
✅ Yes votes (events present): 7
❌ No votes (empty events): 3

Last vote: 2m ago - Yes
   Poll: 2854940
   TX: https://axelarscan.io/tx/66448A57AB42B43E703A1F062107B606B314C0A0D35333FE4F11EF12ECA0CEE2

📋 Recent votes (last 10):
  1. ✅ Yes - Poll 2854940 (2m ago)
     Chain: base | Events: 1
  2. ❌ No - Poll 2854939 (3m ago)
     Chain: ethereum | Events: 0
  3. ✅ Yes - Poll 2854938 (5m ago)
     Chain: avalanche | Events: 2
```

## Usage

Run the monitor for a specific validator:

```bash
VALIDATOR_ADDRESS=axelarvaloper1... npm run dev:single
```

Or in production:

```bash
npm run build
VALIDATOR_ADDRESS=axelarvaloper1... npm run start:single
```

## Transaction Structure

The monitor decodes transactions that contain:

```json
{
  "@type": "/axelar.reward.v1beta1.RefundMsgRequest",
  "inner_message": {
    "@type": "/axelar.vote.v1beta1.VoteRequest",
    "vote": {
      "@type": "/axelar.evm.v1beta1.VoteEvents",
      "chain": "base",
      "events": [
        {
          "chain": "base",
          "tx_id": "0x...",
          "index": "6",
          "status": "STATUS_UNSPECIFIED",
          "contract_call": {
            "sender": "0x...",
            "destination_chain": "binance",
            "contract_address": "0x...",
            "payload_hash": "0x..."
          }
        }
      ]
    }
  }
}
```

## Why This Matters

- **Yes votes (events present)**: Validator found cross-chain events to confirm
- **No votes (empty events)**: Validator didn't find any events to confirm
- Helps track validator participation and voting patterns
- Useful for debugging if a validator is missing events that others are finding

## Verification

The script correctly decodes VoteEvents by:

1. **Fetching from LCD**: Uses `https://lcd-axelar.imperator.co/cosmos/tx/v1beta1/txs/{txHash}`
2. **Parsing structure**: Navigates through `RefundMsgRequest` → `VoteRequest` → `VoteEvents`
3. **Counting events**: Checks `vote.events.length` to determine Yes/No

### Example Transaction Structure

Transaction: `66448A57AB42B43E703A1F062107B606B314C0A0D35333FE4F11EF12ECA0CEE2`

```json
{
  "@type": "/axelar.reward.v1beta1.RefundMsgRequest",
  "inner_message": {
    "@type": "/axelar.vote.v1beta1.VoteRequest",
    "vote": {
      "@type": "/axelar.evm.v1beta1.VoteEvents",
      "chain": "base",
      "events": [
        {
          "chain": "base",
          "tx_id": "0xbb7b24e0...",
          "index": "6",
          "contract_call": { ... }
        }
      ]
    }
  }
}
```

Result: **Yes** (1 event found)

See full transaction: https://axelarscan.io/tx/66448A57AB42B43E703A1F062107B606B314C0A0D35333FE4F11EF12ECA0CEE2

