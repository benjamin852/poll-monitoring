/**
 * Validator Voting Monitor - Tracks validator voting behavior on Axelar
 * 
 * Monitors validators via WebSocket and tracks:
 * - Vote participation per validator
 * - Consensus tracking (identifies validators voting differently from majority)
 * - Missed votes
 * - Voting performance metrics
 * 
 * How it works:
 * 1. Subscribes to vote events via WebSocket
 * 2. Decodes transaction protobuf to extract vote message
 * 3. Hashes vote content to identify unique votes
 * 4. Compares votes to find majority consensus
 * 5. Flags validators who vote differently from the majority
 * 
 * Note: The monitor identifies when validators disagree (vote differently),
 * but cannot determine which vote is "correct" without external verification.
 * Use Axelarscan to verify whether majority or minority was correct.
 */

import WebSocket from 'ws';
import { Logger } from './logger';
import { Config, TendermintEvent, WebSocketMessage } from './types';
import { decodeTxRaw } from '@cosmjs/proto-signing';

interface VoteData {
  voter: string;
  voteContent: any;  // The actual vote data (yes/no, confirmation details, etc.)
  timestamp: number;
}

interface PollInfo {
  pollId: string;
  module: string;
  state: string;
  voters: Set<string>;
  voteData: Map<string, VoteData>;  // Track actual vote content per validator
  voteTallies: Map<string, number>;  // Track vote tallies (vote hash -> count)
  eligibleValidators?: Set<string>;
  createdAt: number;
}

interface ValidatorStats {
  validatorAddress: string;
  totalVotes: number;
  missedVotes: number;
  incorrectVotes: number;  // NEW: votes that didn't match the majority
  correctVotes: number;    // NEW: votes that matched the majority
  lastVoteTime?: number;
  pollsVoted: string[];
  pollsMissed: string[];
  pollsVotedIncorrectly: string[];  // NEW: polls where validator voted wrong
}

export class ValidatorVotingMonitor {
  private ws: WebSocket | null = null;
  private logger: Logger;
  private config: Config;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 5000;

  // Track active polls
  private activePolls: Map<string, PollInfo> = new Map();
  
  // Track validator statistics
  private validatorStats: Map<string, ValidatorStats> = new Map();

  // Track all known validators
  private knownValidators: Set<string> = new Set();

  // Debug mode - set to true to see all event attributes
  private debugMode: boolean = false;

  constructor(config: Config, debugMode: boolean = false) {
    this.config = config;
    this.logger = new Logger(config.logFile.replace('.log', '_validators.log'));
    this.debugMode = debugMode;
  }

  private decodeAttributes(attributes: TendermintEvent['attributes']): Record<string, string> {
    const decoded: Record<string, string> = {};
    
    for (const attr of attributes) {
      try {
        const key = Buffer.from(attr.key, 'base64').toString('utf-8');
        let value = Buffer.from(attr.value, 'base64').toString('utf-8');
        
        // Strip surrounding quotes if present (Cosmos SDK sometimes adds them)
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.slice(1, -1);
        }
        
        decoded[key] = value;
      } catch (error) {
        // Skip malformed attributes
      }
    }
    
    return decoded;
  }

  private getOrCreateValidatorStats(validator: string): ValidatorStats {
    if (!this.validatorStats.has(validator)) {
      this.validatorStats.set(validator, {
        validatorAddress: validator,
        totalVotes: 0,
        missedVotes: 0,
        incorrectVotes: 0,
        correctVotes: 0,
        pollsVoted: [],
        pollsMissed: [],
        pollsVotedIncorrectly: [],
      });
    }
    return this.validatorStats.get(validator)!;
  }

  private handleVotedEvent(attributes: Record<string, string>, blockHeight: string, allEvents?: TendermintEvent[], voteContentHash?: string): void {
    const pollId = attributes.poll;
    const voter = attributes.voter;
    const state = attributes.state;
    const module = attributes.module;



    console.log(attributes, 'the attributes')
    if (!pollId || !voter) {
      return;
    }

    // Track this validator
    this.knownValidators.add(voter);

    // Get or create poll info
    const isNewPoll = !this.activePolls.has(pollId);
    if (isNewPoll) {
      this.activePolls.set(pollId, {
        pollId,
        module: module || 'unknown',
        state: 'POLL_STATE_PENDING',  // Always start as PENDING
        voters: new Set(),
        voteData: new Map(),
        voteTallies: new Map(),
        createdAt: Date.now(),
      });
    }

    const poll = this.activePolls.get(pollId)!;
    const previousState = poll.state;
    const wasCompleted = poll.state === 'POLL_STATE_COMPLETED';
    
    poll.voters.add(voter);
    poll.state = state;  // Update to current state

    // Use transaction hash to identify vote content
    // If we have a hash from the transaction, use it; otherwise use attributes or 'unknown'
    const voteContent = voteContentHash || attributes.data || attributes.vote || attributes.content || 'unknown';
    
    poll.voteData.set(voter, {
      voter,
      voteContent,
      timestamp: Date.now(),
    });
    
    // Track vote tallies
    const currentTally = poll.voteTallies.get(voteContent) || 0;
    poll.voteTallies.set(voteContent, currentTally + 1);

    // Update validator stats
    const stats = this.getOrCreateValidatorStats(voter);
    stats.totalVotes++;
    stats.lastVoteTime = Date.now();
    stats.pollsVoted.push(pollId);

    this.logger.info(`✅ Vote recorded - Validator: ${this.formatValidator(voter)}, Poll: ${pollId}, State: ${state}, Module: ${module}, Block: ${blockHeight}`);
    
    // Check if poll just completed (state changed to COMPLETED)
    if (state === 'POLL_STATE_COMPLETED' && !wasCompleted) {
      const voterCount = poll.voters.size;
      this.logger.success(`✅ Poll ${pollId} completed - ${voterCount} validators voted (Block: ${blockHeight})`);
      
      // Wait 10 seconds after completion to collect late votes, then check consensus
      setTimeout(() => {
        this.checkPollVoteCorrectnessLocal(pollId, poll);
      }, 10000); // 10 seconds to allow late votes to arrive
    }
  }

  private async handlePollCompleted(attributes: Record<string, string>, blockHeight: string): Promise<void> {
    const pollId = attributes.poll_id;
    if (!pollId || !this.activePolls.has(pollId)) return;

    const poll = this.activePolls.get(pollId)!;
    this.logger.success(`✅ Poll ${pollId} completed - ${poll.voters.size} validators voted (Block: ${blockHeight})`);
    
    // Wait 10 seconds to collect late votes, then check consensus
    setTimeout(() => {
      this.checkPollVoteCorrectnessLocal(pollId, poll);
    }, 10000);
    
    setTimeout(() => this.activePolls.delete(pollId), 60000);
  }

  private handlePollFailed(attributes: Record<string, string>, blockHeight: string): void {
    const pollId = attributes.poll_id;
    if (!pollId) return;

    const poll = this.activePolls.get(pollId);
    const voterCount = poll ? poll.voters.size : 0;

    this.logger.alert(`🚨 Poll ${pollId} FAILED - ${voterCount} validators voted (Block: ${blockHeight})`);
    this.identifyMissingVoters(pollId);
    if (poll) this.activePolls.delete(pollId);
  }

  private handlePollExpired(attributes: Record<string, string>, blockHeight: string): void {
    const pollId = attributes.poll_id;
    if (!pollId) return;

    const poll = this.activePolls.get(pollId);
    const voterCount = poll ? poll.voters.size : 0;

    this.logger.alert(`⏰ Poll ${pollId} EXPIRED - ${voterCount} validators voted (Block: ${blockHeight})`);
    this.identifyMissingVoters(pollId);
    if (poll) this.activePolls.delete(pollId);
  }

  private identifyMissingVoters(pollId: string): void {
    const poll = this.activePolls.get(pollId);
    if (!poll || this.knownValidators.size === 0) return;

    const nonVoters: string[] = [];
    
    for (const validator of this.knownValidators) {
      if (!poll.voters.has(validator)) {
        nonVoters.push(validator);
        const stats = this.getOrCreateValidatorStats(validator);
        stats.missedVotes++;
        stats.pollsMissed.push(pollId);
      }
    }

    if (nonVoters.length > 0) {
      this.logger.warn(`⚠️  ${nonVoters.length} validators did NOT vote: ${nonVoters.slice(0, 5).map(v => this.formatValidator(v)).join(', ')}${nonVoters.length > 5 ? '...' : ''}`);
    }
  }

  private formatValidator(address: string): string {
    // Show first 8 and last 6 characters of address
    if (address.length > 20) {
      return `${address.substring(0, 10)}...${address.substring(address.length - 6)}`;
    }
    return address;
  }

  private hashString(str: string): string {
    // Simple hash function for vote content
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return hash.toString(36);
  }

  private checkPollVoteCorrectnessLocal(pollId: string, poll: PollInfo): void {
    try {
      // If no vote data collected, mark all as correct (participation only)
      if (poll.voteData.size === 0 || poll.voteTallies.size === 0) {
        for (const voter of poll.voters) {
          this.getOrCreateValidatorStats(voter).correctVotes++;
        }
        return;
      }

      // Find the majority vote (highest tally)
      let majorityVote = '';
      let maxTally = 0;
      
      for (const [voteContent, count] of poll.voteTallies.entries()) {
        if (count > maxTally) {
          maxTally = count;
          majorityVote = voteContent;
        }
      }

      if (!majorityVote) {
        for (const voter of poll.voters) {
          this.getOrCreateValidatorStats(voter).correctVotes++;
        }
        return;
      }

      // Categorize voters based on whether they voted with the majority
      const correctVoters: string[] = [];
      const incorrectVoters: string[] = [];
      
      for (const [voter, voteData] of poll.voteData.entries()) {
        if (voteData.voteContent === majorityVote) {
          correctVoters.push(voter);
          this.getOrCreateValidatorStats(voter).correctVotes++;
        } else {
          incorrectVoters.push(voter);
          const stats = this.getOrCreateValidatorStats(voter);
          stats.incorrectVotes++;
          stats.pollsVotedIncorrectly.push(pollId);
        }
      }

      // Log results
      const majorityPercent = ((maxTally / poll.voteData.size) * 100).toFixed(1);
      this.logger.success(`📊 Poll ${pollId}: ${correctVoters.length} validators with majority (${majorityPercent}%), ${incorrectVoters.length} voted differently`);
      
      if (incorrectVoters.length > 0) {
        this.logger.alert(`⚠️  Poll ${pollId}: ${incorrectVoters.length} validators voted differently from majority (check Axelarscan to verify correctness):`);
        incorrectVoters.slice(0, 10).forEach(v => {
          this.logger.alert(`   ${this.formatValidator(v)}`);
        });
        if (incorrectVoters.length > 10) {
          this.logger.alert(`   ... and ${incorrectVoters.length - 10} more`);
        }
      }
      
    } catch (error) {
      this.logger.error(`Failed to check vote correctness: ${error instanceof Error ? error.message : error}`);
      // Fallback: mark all as correct
      for (const voter of poll.voters) {
        this.getOrCreateValidatorStats(voter).correctVotes++;
      }
    }
  }


  private async subscribe(): Promise<void> {
    if (!this.ws) return;

    const subscriptions = [
      {
        jsonrpc: '2.0',
        method: 'subscribe',
        id: 'voted-1',
        params: { query: "tm.event='Tx' AND axelar.vote.v1beta1.Voted.poll EXISTS" }
      },
      {
        jsonrpc: '2.0',
        method: 'subscribe',
        id: 'poll-failed',
        params: { query: "tm.event='Tx' AND axelar.evm.v1beta1.PollFailed.poll_id EXISTS" }
      },
      {
        jsonrpc: '2.0',
        method: 'subscribe',
        id: 'poll-expired',
        params: { query: "tm.event='Tx' AND axelar.evm.v1beta1.PollExpired.poll_id EXISTS" }
      },
      {
        jsonrpc: '2.0',
        method: 'subscribe',
        id: 'poll-completed',
        params: { query: "tm.event='Tx' AND axelar.evm.v1beta1.PollCompleted.poll_id EXISTS" }
      }
    ];

    for (const sub of subscriptions) {
      this.ws.send(JSON.stringify(sub));
    }
  }

  private async handleMessage(data: WebSocket.Data): Promise<void> {
    try {
      const message: WebSocketMessage = JSON.parse(data.toString());

      if (message.result && !message.result.data) {
        this.logger.success(`✅ Subscription ${message.id} confirmed`);
        return;
      }
      
      if (message.error) {
        this.logger.error(`Subscription error: ${message.error.message}`);
        return;
      }
      
      if (message.result?.data?.value?.TxResult) {
        const txResult = message.result.data.value.TxResult;
        const events = txResult.result.events;
        
        // Extract vote content from transaction by decoding protobuf
        let voteContentHash: string | undefined;
        const txResultAny = txResult as any;
        if (txResultAny.tx) {
          try {
            // Decode the base64-encoded protobuf transaction
            const txBytes = Buffer.from(txResultAny.tx, 'base64');
            const decodedTx = decodeTxRaw(txBytes);
            
            // Extract vote message (usually the second message after RefundMsgRequest)
            const voteMessage = decodedTx.body.messages.find((msg: any) => 
              msg.typeUrl === '/axelar.vote.v1beta1.VoteRequest'
            );
            
            if (voteMessage && voteMessage.value) {
              // Hash only the vote content, not the signature/fee/etc
              // The vote value contains the actual vote data
              const voteContentBytes = voteMessage.value;
              voteContentHash = this.hashString(Buffer.from(voteContentBytes).toString('base64'));
            }
          } catch (err) {
            // If decoding fails, fall back to basic tracking
            // this.logger.warn(`Failed to decode tx: ${err}`);
          }
        }
        
        for (const event of events) {
          const attributes = this.decodeAttributes(event.attributes);
          
          if (event.type === 'axelar.vote.v1beta1.Voted') {
            this.handleVotedEvent(attributes, txResult.height, events, voteContentHash);
          } else if (event.type.includes('PollCompleted')) {
            await this.handlePollCompleted(attributes, txResult.height);
          } else if (event.type.includes('PollFailed')) {
            this.handlePollFailed(attributes, txResult.height);
          } else if (event.type.includes('PollExpired')) {
            this.handlePollExpired(attributes, txResult.height);
          }
        }
      }
    } catch (error) {
      this.logger.error(`Failed to process message: ${error}`);
    }
  }

  private connect(): void {
    this.logger.info('='.repeat(60));
    this.logger.info('🔍 Axelar Validator Voting Monitor');
    this.logger.info(`   Connecting to: ${this.config.wsUrl}`);
    this.logger.info('='.repeat(60));

    this.ws = new WebSocket(this.config.wsUrl);

    this.ws.on('open', () => {
      this.logger.success('🔗 Connected');
      this.reconnectAttempts = 0;
      this.subscribe();
      this.logger.info('👂 Listening for validator votes...\n');
      
      // Start periodic reporting
      this.startPeriodicReporting();
    });

    this.ws.on('message', (data) => {
      this.handleMessage(data);
    });

    this.ws.on('error', (error) => {
      this.logger.error(`WebSocket error: ${error.message}`);
    });

    this.ws.on('close', () => {
      this.logger.warn('🔌 Connection closed');
      this.reconnect();
    });
  }

  private reconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.logger.error('❌ Max reconnection attempts reached');
      process.exit(1);
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * this.reconnectAttempts;

    this.logger.info(`🔄 Reconnecting in ${delay / 1000}s...`);

    setTimeout(() => {
      this.connect();
    }, delay);
  }

  private startPeriodicReporting(): void {
    // Report statistics every 30 seconds (change to 300000 for 5 minutes in production)
    setInterval(() => {
      this.printStatistics();
    }, 30000); // 30 seconds for testing, 300000 for production (5 minutes)
  }

  private printStatistics(): void {
    this.logger.info('\n' + '='.repeat(60));
    this.logger.info('📊 Validator Voting Statistics');
    this.logger.info('='.repeat(60));

    if (this.validatorStats.size === 0) {
      this.logger.info('No voting data collected yet');
      this.logger.info('='.repeat(60) + '\n');
      return;
    }

    const sortedValidators = Array.from(this.validatorStats.values())
      .sort((a, b) => b.totalVotes - a.totalVotes);

    for (const stats of sortedValidators) {
      const totalOpp = stats.totalVotes + stats.missedVotes;
      const participation = totalOpp > 0 ? ((stats.totalVotes / totalOpp) * 100).toFixed(1) : 'N/A';
      const correctness = stats.totalVotes > 0 ? ((stats.correctVotes / stats.totalVotes) * 100).toFixed(1) : 'N/A';
      
      const hasIssues = stats.missedVotes > 5 || stats.incorrectVotes > 5;
      const hasMinor = stats.missedVotes > 0 || stats.incorrectVotes > 0;
      const status = hasIssues ? '🔴' : hasMinor ? '🟡' : '🟢';
      
      const lastVote = stats.lastVoteTime ? `${Math.floor((Date.now() - stats.lastVoteTime) / 60000)}m ago` : 'N/A';
      
      this.logger.info(`${status} ${this.formatValidator(stats.validatorAddress)}`);
      this.logger.info(`   Votes: ${stats.totalVotes} (✅${stats.correctVotes} ❌${stats.incorrectVotes}) | Missed: ${stats.missedVotes} | Part: ${participation}% | Correct: ${correctness}% | Last: ${lastVote}`);
      
      if (stats.incorrectVotes > 0) {
        this.logger.warn(`   ⚠️  ${stats.incorrectVotes} incorrect votes!`);
      }
    }

    const totalVotes = sortedValidators.reduce((sum, s) => sum + s.totalVotes, 0);
    const totalCorrect = sortedValidators.reduce((sum, s) => sum + s.correctVotes, 0);
    const totalIncorrect = sortedValidators.reduce((sum, s) => sum + s.incorrectVotes, 0);
    const totalMissed = sortedValidators.reduce((sum, s) => sum + s.missedVotes, 0);
    const netCorrectness = totalVotes > 0 ? ((totalCorrect / totalVotes) * 100).toFixed(1) : 'N/A';
    
    this.logger.info(`\n📈 Summary: ${this.validatorStats.size} validators | ${this.activePolls.size} active polls`);
    this.logger.info(`   Votes: ${totalVotes} (✅${totalCorrect} ❌${totalIncorrect}) | Missed: ${totalMissed} | Network: ${netCorrectness}%`);
    this.logger.info('='.repeat(60) + '\n');
  }

  public getValidatorStats(validator: string): ValidatorStats | undefined {
    return this.validatorStats.get(validator);
  }

  public getAllStats(): Map<string, ValidatorStats> {
    return new Map(this.validatorStats);
  }

  public printValidatorReport(validator: string): void {
    const stats = this.validatorStats.get(validator);
    if (!stats) {
      this.logger.warn(`No data found for validator: ${validator}`);
      return;
    }


    const totalOpp = stats.totalVotes + stats.missedVotes;
    const participation = totalOpp > 0 ? ((stats.totalVotes / totalOpp) * 100).toFixed(2) : 'N/A';
    const correctness = stats.totalVotes > 0 ? ((stats.correctVotes / stats.totalVotes) * 100).toFixed(2) : 'N/A';

    this.logger.info('\n' + '='.repeat(60));
    this.logger.info(`📊 ${validator}`);
    this.logger.info('='.repeat(60));
    this.logger.info(`Votes: ${stats.totalVotes} (✅${stats.correctVotes} ❌${stats.incorrectVotes}) | Missed: ${stats.missedVotes}`);
    this.logger.info(`Participation: ${participation}% | Correctness: ${correctness}%`);
    
    if (stats.lastVoteTime) {
      this.logger.info(`Last Vote: ${new Date(stats.lastVoteTime).toISOString()}`);
    }
    
    if (stats.pollsVotedIncorrectly.length > 0) {
      this.logger.warn(`\n⚠️  Incorrect polls (last 10): ${stats.pollsVotedIncorrectly.slice(-10).join(', ')}`);
    }
    
    if (stats.pollsMissed.length > 0) {
      this.logger.info(`\nMissed polls (last 10): ${stats.pollsMissed.slice(-10).join(', ')}`);
    }
    
    this.logger.info('='.repeat(60) + '\n');
  }

  public start(): void {
    this.connect();

    process.on('SIGINT', () => {
      this.logger.info('\n👋 Shutting down...');
      this.printStatistics();
      if (this.ws) this.ws.close();
      process.exit(0);
    });
  }
}

