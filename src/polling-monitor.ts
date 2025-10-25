
import WebSocket from 'ws';
import { Logger } from './logger';
import { Config, TendermintEvent, WebSocketMessage } from './types';

interface PollInfo {
  pollId: string;
  module: string;
  state: string;
  voters: Set<string>;
  createdAt: number;
  hasConfirmation?: boolean;
  txId?: string; // The transaction ID from the initiated tx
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

  // Track polls waiting for confirmation (poll_id -> timeout)
  private completedPolls: Map<string, NodeJS.Timeout> = new Map();

  // Track polls that have been finalized (succeeded or failed) to prevent re-processing
  private finalizedPolls: Set<string> = new Set();


  constructor(config: Config) {
    this.config = config;
    this.logger = new Logger(config.logFile);
  }

  private decodeAttributes(attributes: TendermintEvent['attributes']): Record<string, string> {
    const decoded: Record<string, string> = {};

    for (const attr of attributes) {
      try {
        const key = Buffer.from(attr.key, 'base64').toString('utf-8');
        let value = Buffer.from(attr.value, 'base64').toString('utf-8');

        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.slice(1, -1);
        }

        decoded[key] = value;
      } catch (error) {
        this.logger.error(`Error decoding attributes: ${error}`);
      }
    }

    return decoded;
  }


  private handleVotedEvent(attributes: Record<string, string>, blockHeight: string): void {
    const pollId = attributes.poll;
    const voter = attributes.voter;
    const state = attributes.state;
    const module = attributes.module;



    if (!pollId || !voter) {
      return;
    }

    // Skip if this poll has already been finalized
    if (this.finalizedPolls.has(pollId)) {
      return;
    }

    // Get or create poll info
    if (!this.activePolls.has(pollId)) {
      this.activePolls.set(pollId, {
        pollId,
        module: module || 'unknown',
        state: 'POLL_STATE_PENDING',
        voters: new Set(),
        createdAt: Date.now(),
      });
    }

    const poll = this.activePolls.get(pollId)!;
    const wasCompleted = poll.state !== 'POLL_STATE_COMPLETED' && state === 'POLL_STATE_COMPLETED';

    poll.voters.add(voter);
    poll.state = state;

    this.logger.info(`✅ ${this.formatValidator(voter)} voted on Poll: ${pollId}`);

    // When poll transitions to COMPLETED, wait for EVMEventConfirmed
    // Only start waiting if we haven't already handled this poll
    if (wasCompleted && !poll.hasConfirmation) {
      this.startConfirmationWait(pollId);
    }
  }

  private startConfirmationWait(pollId: string): void {
    // Don't start a new timeout if poll is already finalized
    if (this.finalizedPolls.has(pollId)) {
      return;
    }

    // Clear any existing timeout for this poll
    const existingTimeout = this.completedPolls.get(pollId);
    if (existingTimeout) {
      clearTimeout(existingTimeout);
    }

    // Set a timeout to report failure if no EVMEventConfirmed is received
    const timeout = setTimeout(() => {
      // Only report failure if we're still waiting for this poll
      if (!this.completedPolls.has(pollId) || this.finalizedPolls.has(pollId)) {
        return; // Already handled
      }

      const poll = this.activePolls.get(pollId);
      if (poll && !poll.hasConfirmation) {
        this.logger.alert(`\n🚨 Poll ${pollId} FAILED (${poll.voters.size} validators voted)`);

        // Mark as finalized and clean up
        this.finalizedPolls.add(pollId);
        this.activePolls.delete(pollId);
        this.completedPolls.delete(pollId);
      }
    }, 10000); // Wait 10 seconds

    this.completedPolls.set(pollId, timeout);
  }

  private handleEVMEventConfirmed(pollId: string): void {
    const timeout = this.completedPolls.get(pollId);
    if (timeout) {
      clearTimeout(timeout);
    }
    this.completedPolls.delete(pollId);

    const poll = this.activePolls.get(pollId);
    if (!poll) return;

    poll.hasConfirmation = true;

    this.logger.success(`\n✅ Poll ${pollId} SUCCEEDED (${poll.voters.size} validators voted)`);

    // Mark as finalized and clean up
    this.finalizedPolls.add(pollId);
    this.activePolls.delete(pollId);
  }

  private async handlePollCompleted(attributes: Record<string, string>, blockHeight: string): Promise<void> {
    // Check event contains poll_id
    const pollId = attributes.poll_id;
    if (!pollId) return;

    // Ensure poll is tracked in activePolls
    const poll = this.activePolls.get(pollId);
    if (!poll) return;

    const voters = Array.from(poll.voters);

    this.logger.success(`\n✅ Poll ${pollId} SUCCEEDED (${voters.length} validators voted)`);

    this.activePolls.delete(pollId);
  }

  private handlePollFailed(attributes: Record<string, string>, blockHeight: string): void {
    const pollId = attributes.poll_id;
    if (!pollId) return;

    const poll = this.activePolls.get(pollId);
    if (!poll) return;

    const voters = Array.from(poll.voters);

    this.logger.alert(`\n🚨 Poll ${pollId} FAILED (${voters.length} validators voted)`);
    this.logger.info('');

    this.activePolls.delete(pollId);
  }

  private handlePollExpired(attributes: Record<string, string>, blockHeight: string): void {
    const pollId = attributes.poll_id;
    if (!pollId) return;

    const poll = this.activePolls.get(pollId);
    if (!poll) return;

    const voters = Array.from(poll.voters);

    this.logger.alert(`\n⏰ Poll ${pollId} EXPIRED (${voters.length} validators voted)`);
    this.logger.info('');

    this.activePolls.delete(pollId);
  }


  private formatValidator(address: string): string {
    // Show first 8 and last 6 chars of addr
    if (address.length > 20) {
      return `${address.substring(0, 10)}...${address.substring(address.length - 6)}`;
    }
    return address;
  }



  //TODO: confirm i need to subscribe to all these. Dont think expired & failed are needed.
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

        // Check if this tx has both Voted and EVMEventConfirmed events
        let votedPollId: string | null = null;
        let hasEVMEventConfirmed = false;

        for (const event of events) {
          const attributes = this.decodeAttributes(event.attributes);


          if (event.type === 'axelar.vote.v1beta1.Voted') {
            votedPollId = attributes.poll;
            this.handleVotedEvent(attributes, txResult.height);
          } else if (event.type === 'axelar.evm.v1beta1.EVMEventConfirmed') {
            hasEVMEventConfirmed = true;
          } else if (event.type.includes('PollCompleted')) {
            await this.handlePollCompleted(attributes, txResult.height);
          } else if (event.type.includes('PollFailed')) {
            this.handlePollFailed(attributes, txResult.height);
          } else if (event.type.includes('PollExpired')) {
            this.handlePollExpired(attributes, txResult.height);
          }
        }

        // If this tx has both Voted and EVMEventConfirmed, it's a confirmation tx
        if (votedPollId && hasEVMEventConfirmed && this.completedPolls.has(votedPollId)) {
          this.handleEVMEventConfirmed(votedPollId);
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
    // Report active polls every 30 seconds
    setInterval(() => {
      this.printActivePollsSummary();
    }, 30000);
  }

  private printActivePollsSummary(): void {
    this.logger.info('\n' + '='.repeat(60));
    this.logger.info('📊 Active Polls Summary');
    this.logger.info('='.repeat(60));

    if (this.activePolls.size === 0) {
      this.logger.info('No active polls');
      this.logger.info('='.repeat(60) + '\n');
      return;
    }

    for (const [pollId, poll] of this.activePolls.entries()) {
      const age = Math.floor((Date.now() - poll.createdAt) / 60000);
      this.logger.info(`\nPoll ${pollId}:`);
      this.logger.info(`State: ${poll.state}`);
      this.logger.info(`Votes: ${poll.voters.size}`);
    }

    this.logger.info(`\n📈 Total active polls: ${this.activePolls.size}`);
    this.logger.info('='.repeat(60) + '\n');
  }

  public start(): void {
    this.connect();

    process.on('SIGINT', () => {
      this.logger.info('\n👋 Shutting down');
      this.printActivePollsSummary();
      if (this.ws) this.ws.close();
      process.exit(0);
    });
  }
}

