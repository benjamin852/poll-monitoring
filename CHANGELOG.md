# Changelog

## [2.0.0] - Validator Voting Monitor Added

### Added

#### New Validator Voting Monitor
- **`src/validator-monitor.ts`** - Complete validator voting tracking system
  - Tracks individual validator votes on polls
  - Identifies validators who miss votes
  - Calculates participation rates per validator
  - Provides periodic statistics reports (every 5 minutes)
  - Shows which validators voted vs. missed on failed/expired polls

#### New Entry Points
- **`src/validator-index.ts`** - Run validator monitor standalone
- **`src/combined-index.ts`** - Run both poll and validator monitors simultaneously

#### Documentation
- **`VALIDATOR_MONITOR.md`** - Comprehensive guide to validator monitoring
  - How it works
  - Usage examples
  - Output samples
  - Troubleshooting
  - API reference

#### New NPM Scripts
- `npm run dev:validator` - Run validator monitor in development
- `npm run dev:combined` - Run both monitors in development
- `npm run start:validator` - Run validator monitor in production
- `npm run start:combined` - Run both monitors in production

### Changed

#### Updated Documentation
- **`README.md`** enhanced with:
  - Validator monitoring section
  - Combined mode instructions
  - Validator statistics examples
  - Updated architecture diagram
  - New log file locations
  - Usage examples for all modes

#### Updated Configuration
- **`package.json`** - Added new scripts for validator and combined modes

### Features of Validator Monitor

#### Real-time Tracking
- Monitors `axelar.vote.v1beta1.Voted` events
- Tracks all validator votes as they happen
- Correlates votes with poll outcomes

#### Per-Validator Statistics
- Total votes cast
- Missed votes count
- Participation rate percentage
- Last vote timestamp
- Complete poll history (voted and missed)

#### Intelligent Reporting
- 🟢 Green status: Perfect voting record
- 🟡 Yellow status: Minor issues (1-5 missed votes)
- 🔴 Red status: Needs attention (6+ missed votes)

#### Failed/Expired Poll Analysis
- Shows which validators voted on failed polls
- Identifies non-voting validators
- Tracks missed vote opportunities

#### Automatic Statistics
- Periodic reports every 5 minutes
- Summary statistics for entire validator set
- Active poll tracking
- Network-wide participation metrics

### Log Files

Two separate log files for better organization:
- `~/axelar_poll_monitor.log` - Poll monitor events
- `~/axelar_poll_monitor_validators.log` - Validator voting statistics

### Use Cases

1. **Validator Operators**: Monitor your own validator's voting performance
2. **Network Monitoring**: Track overall validator health and participation
3. **Compliance**: Ensure validators are meeting voting requirements
4. **Alerting**: Identify validators with poor participation rates
5. **Analysis**: Understand voting patterns and validator reliability

### Technical Details

#### Events Monitored
- `axelar.vote.v1beta1.Voted` - Individual validator votes
- `axelar.evm.v1beta1.PollCompleted` - Successful poll completion
- `axelar.evm.v1beta1.PollFailed` - Poll consensus failure
- `axelar.evm.v1beta1.PollExpired` - Poll timeout

#### Data Structures
- `PollInfo` - Tracks active polls and their voters
- `ValidatorStats` - Per-validator metrics and history
- Automatic cleanup of completed polls

#### Architecture
- Independent monitor classes (can run separately)
- Shared configuration and logging infrastructure
- Efficient in-memory tracking with periodic reporting
- Graceful reconnection handling

### Backward Compatibility

- Original poll monitor unchanged and fully functional
- All existing scripts continue to work
- No breaking changes to existing functionality
- New features are additive only

### Migration Guide

#### Existing Users
No changes needed. Your current setup will continue to work:
```bash
npm run dev    # Still works for poll monitor
npm start      # Still works for poll monitor
```

#### New Users
Choose your monitoring mode:
```bash
# Poll monitoring only (original)
npm run dev

# Validator voting monitoring only (new)
npm run dev:validator

# Both monitors (new)
npm run dev:combined
```

### Examples

#### Starting Validator Monitor
```bash
npm run dev:validator
```

#### Sample Output
```
✅ Vote recorded - Validator: axelarvaloper1abc...def123, Poll: ethereum-1234, State: Pending
🚨 Poll ethereum-5678 FAILED - Only 5 validators voted
⚠️  Validators who did NOT vote on poll ethereum-5678: axelarvaloper1bad...actor1, ...

📊 Validator Voting Statistics
🟢 axelarvaloper1abc...def123
   Total Votes: 45 | Missed: 0 | Participation: 100.0%
```

## [1.0.0] - Initial Release

### Added
- Poll failure monitoring
- Poll expiration detection
- Poll completion logging
- WebSocket connection to axelar-core
- Automatic reconnection
- File logging
- Basic alerting infrastructure

