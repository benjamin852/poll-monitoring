# Viewing Vote Content

## What's Available

The validator monitor now attempts to capture and display the actual vote content submitted by validators. Here's what you'll see:

### Normal Mode

In normal mode, the monitor shows:
- Validator address
- Poll ID
- Vote state (Pending/Completed/Failed)
- Module (which module the vote is for)
- Block height
- Vote content (if available in transaction events)

Example output:
```
✅ Vote recorded - Validator: axelarvaloper1abc...def123, Poll: ethereum-1234, State: Pending, Module: evm, Block: 5678901
   Vote content: {"type":"deposit_confirmation","tx_id":"0xabc123...","amount":"1000000"}
```

### Debug Mode (See Everything)

Debug mode logs **ALL** events and attributes from every transaction, helping you discover what vote data is available:

```bash
# Run with debug mode enabled
DEBUG=true npm run dev:validator

# Or in combined mode
DEBUG=true npm run dev:combined
```

Debug mode output example:
```
=== Transaction at block 5678901 ===
Event: message
Attributes: {
  "action": "/axelar.vote.v1beta1.VoteRequest",
  "sender": "axelar1abc123...",
  "module": "vote"
}
Event: axelar.vote.v1beta1.Voted
Attributes: {
  "module": "evm",
  "action": "Vote",
  "poll": "ethereum-1234",
  "voter": "axelarvaloper1abc...def123",
  "state": "Pending"
}
Event: transfer
Attributes: {
  "recipient": "...",
  "amount": "..."
}
=== End Transaction ===
```

## Understanding Vote Content

### What is Vote Content?

Vote content is the actual data validators submit when voting on a poll. The content varies by module:

#### EVM Module Votes
- **Deposit Confirmation**: Transaction hash, amount, recipient
- **Gateway TX Confirmation**: Transaction hash, chain, status
- **Token Deployment**: Token details, chain
- **Transfer Key**: New key information

#### Multisig Module Votes
- **Keygen**: Key generation data
- **Signing**: Signature data

### Why Vote Content May Not Always Show

The `Voted` event itself doesn't contain the vote content - it only contains metadata:
- Module
- Action
- Poll ID
- Voter address
- State

The actual vote content is in the transaction message, but:
1. **Not emitted in events**: Cosmos SDK doesn't automatically emit message data in events
2. **Size limitations**: Vote content can be large (especially for confirmations)
3. **Privacy**: Some vote data may be intentionally not logged

### How We Try to Extract It

The monitor looks for vote content in:
1. **Message events**: Cosmos SDK `message` events that may contain action data
2. **Transaction attributes**: Other attributes that might have vote-related data
3. **Module-specific events**: Events from the voting module itself

## What You Can Do

### Option 1: Use Debug Mode

Enable debug mode to see ALL available data:
```bash
DEBUG=true npm run dev:validator
```

Then check the logs to see what's available:
```bash
tail -f ~/axelar_poll_monitor_validators.log
```

### Option 2: Query the Chain

If you need the full vote content, query the blockchain directly:

```bash
# Get transaction by hash
axelard query tx <TX_HASH> --node https://axelar-rpc.polkachu.com:443

# Get poll details
axelard query evm poll <POLL_ID> --node https://axelar-rpc.polkachu.com:443
```

### Option 3: Monitor Transaction Data

The WebSocket provides transaction data. You could extend the monitor to:
1. Decode the full transaction message
2. Extract the `VoteRequest` proto message
3. Decode the vote content from the `Vote` Any field

This would require:
- Protobuf definitions
- Transaction decoder
- Module-specific vote type handlers

## Future Enhancements

Potential improvements for vote content extraction:

### 1. Full Transaction Decoding
```typescript
// Pseudo-code
const tx = decodeTx(txResult.tx);
if (tx.messages[0].typeUrl === '/axelar.vote.v1beta1.VoteRequest') {
  const voteRequest = tx.messages[0] as VoteRequest;
  const voteData = voteRequest.vote; // The actual vote content
  // Decode based on module type
}
```

### 2. Module-Specific Decoders
```typescript
// Decode EVM vote
if (module === 'evm') {
  const evmVote = decodeEvmVote(voteData);
  console.log('Confirmation type:', evmVote.type);
  console.log('TX Hash:', evmVote.txHash);
}
```

### 3. Query API Integration
```typescript
// Query vote details from chain
const pollDetails = await queryPoll(pollId);
const voteDetails = pollDetails.votes.find(v => v.voter === validatorAddress);
console.log('Vote data:', voteDetails.data);
```

## Example: Finding Vote Content Manually

If you want to see the actual vote content, you can:

1. **Get the transaction hash** from the logs (it's in the TxResult)
2. **Query the transaction**:
   ```bash
   axelard query tx <TX_HASH> --output json
   ```
3. **Look for the vote message**:
   ```json
   {
     "tx": {
       "body": {
         "messages": [
           {
             "@type": "/axelar.vote.v1beta1.VoteRequest",
             "sender": "axelar1...",
             "poll_id": "123",
             "vote": {
               "@type": "/axelar.evm.v1beta1.VoteConfirmDeposit",
               "tx_id": "0xabc123...",
               "amount": "1000000",
               ...
             }
           }
         ]
       }
     }
   }
   ```

## Current Implementation

The current implementation:
- ✅ Logs validator, poll, state, module, block
- ✅ Attempts to extract vote content from message events
- ✅ Provides debug mode to see all available data
- ✅ Gracefully handles missing vote content
- ❌ Does not decode full transaction messages (would require protobuf)
- ❌ Does not query chain for vote details (would require RPC calls)

## Summary

**In most cases**, you'll see:
- Who voted (validator address)
- Which poll they voted on
- When they voted (block height)
- What module the vote is for
- The vote state

**To see actual vote content**, you may need to:
1. Use debug mode to discover available attributes
2. Query the chain directly for full transaction data
3. Extend the monitor with transaction decoding (requires protobuf)

The metadata alone is usually sufficient for monitoring validator participation, which is the primary goal of this monitor!

