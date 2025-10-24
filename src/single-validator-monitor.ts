/**
 * Single Validator Monitor - Track validator's VoteEvents
 * Shows Yes (events array has data) or No (events array is empty)
 */

import WebSocket from 'ws';
import { Logger } from './logger';
import { Config, TendermintEvent, WebSocketMessage } from './types';
import * as crypto from 'crypto';

interface VoteRecord {
  pollId: string;
  blockHeight: string;
  timestamp: number;
  txHash: string;
  vote: 'Yes' | 'No' | 'Unknown';
  chain?: string;
  eventsCount?: number;
}

export class SingleValidatorMonitor {
  private ws: WebSocket | null = null;
  private logger: Logger;
  private config: Config;
  private validatorAddress: string;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 5000;
  
  private votes: VoteRecord[] = [];
  private totalVotes = 0;
  private yesVotes = 0;
  private noVotes = 0;

  constructor(config: Config, validatorAddress: string) {
    this.config = config;
    this.validatorAddress = validatorAddress;
    this.logger = new Logger(config.logFile.replace('.log', `_${validatorAddress.substring(0, 15)}.log`));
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
        // Skip malformed attributes
      }
    }
    
    return decoded;
  }

  private async fetchVoteEventsData(txHash: string, pollId: string): Promise<{ vote: 'Yes' | 'No' | 'Unknown'; chain?: string; eventsCount?: number }> {
    const retries = 4;
    const initialDelay = 500;
    
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        if (attempt > 0) {
          await new Promise(resolve => setTimeout(resolve, initialDelay * Math.pow(2, attempt - 1)));
        }
        
        const response = await fetch(`https://lcd-axelar.imperator.co/cosmos/tx/v1beta1/txs/${txHash}`, {
          headers: { 'Accept': 'application/json' },
          signal: AbortSignal.timeout(10000)
        });
        
        if (!response.ok) {
          if (response.status === 404 && attempt < retries - 1) continue;
          return { vote: 'Unknown' };
        }
        
        const data: any = await response.json();
        let messages = data.tx?.body?.messages || [];
        
        if (messages.length === 0) continue;
        
        // Unwrap BatchRequest if present
        if (messages[0]?.['@type'] === '/axelar.auxiliary.v1beta1.BatchRequest') {
          messages = messages[0].messages || [];
        }
        
        // Find the vote for this specific poll_id
        for (const msg of messages) {
          let voteRequest = null;
          
          if (msg['@type'] === '/axelar.reward.v1beta1.RefundMsgRequest') {
            voteRequest = msg.inner_message;
          } else if (msg['@type'] === '/axelar.vote.v1beta1.VoteRequest') {
            voteRequest = msg;
          }
          
          if (voteRequest?.['@type'] === '/axelar.vote.v1beta1.VoteRequest' && voteRequest.poll_id === pollId) {
            const vote = voteRequest.vote;
            if (vote?.['@type'] === '/axelar.evm.v1beta1.VoteEvents') {
              const events = vote.events || [];
              return {
                vote: events.length > 0 ? 'Yes' : 'No',
                chain: vote.chain,
                eventsCount: events.length
              };
            }
          }
        }
        
        return { vote: 'Unknown' };
        
      } catch (error) {
        if (attempt === retries - 1) return { vote: 'Unknown' };
      }
    }
    
    return { vote: 'Unknown' };
  }

  private async handleVote(attributes: Record<string, string>, blockHeight: string, txHash: string): Promise<void> {
    if (attributes.voter !== this.validatorAddress) return;
    
    const pollId = attributes.poll;
    const voteData = await this.fetchVoteEventsData(txHash, pollId);
    
    this.totalVotes++;
    if (voteData.vote === 'Yes') this.yesVotes++;
    if (voteData.vote === 'No') this.noVotes++;
    
    this.votes.push({
      pollId,
      blockHeight,
      timestamp: Date.now(),
      txHash,
      vote: voteData.vote,
      chain: voteData.chain,
      eventsCount: voteData.eventsCount,
    });
    
    const voteEmoji = voteData.vote === 'Yes' ? '✅' : voteData.vote === 'No' ? '❌' : '❓';
    this.logger.success(`${voteEmoji} Vote #${this.totalVotes} - ${voteData.vote} - Poll: ${pollId}`);
    if (voteData.chain) {
      this.logger.info(`   Chain: ${voteData.chain} | Events: ${voteData.eventsCount || 0}`);
    }
    this.logger.info(`   Block: ${blockHeight} | TX: https://axelarscan.io/tx/${txHash}`);
  }

  private async subscribe(): Promise<void> {
    if (!this.ws) return;

    const subscription = {
      jsonrpc: '2.0',
      method: 'subscribe',
      id: 'validator-votes',
      params: { 
        query: "tm.event='Tx' AND axelar.vote.v1beta1.Voted.poll EXISTS"
      }
    };

    this.ws.send(JSON.stringify(subscription));
    this.logger.info(`🔍 Filtering for validator: ${this.validatorAddress}`);
  }

  private async handleMessage(data: WebSocket.Data): Promise<void> {
    try {
      const message: WebSocketMessage = JSON.parse(data.toString());
      
      if (message.result && !message.result.data) {
        this.logger.success(`✅ Subscribed to votes from ${this.validatorAddress}`);
        return;
      }
      
      if (message.error) {
        this.logger.error(`Subscription error: ${message.error.message}`);
        return;
      }
      
      if (message.result?.data?.value?.TxResult) {
        const txResult: any = message.result.data.value.TxResult;
        const events = txResult.result.events;
        
        // Get transaction hash
        let txHash: string | undefined;
        const messageResult: any = message.result;
        if (messageResult.events?.['tx.hash']?.[0]) {
          txHash = messageResult.events['tx.hash'][0];
        } else if (txResult.tx) {
          txHash = crypto.createHash('sha256').update(Buffer.from(txResult.tx, 'base64')).digest('hex').toUpperCase();
        }
        
        if (!txHash) return;
        
        for (const event of events) {
          if (event.type === 'axelar.vote.v1beta1.Voted') {
            const attributes = this.decodeAttributes(event.attributes);
            this.handleVote(attributes, txResult.height, txHash).catch(err => {
              this.logger.error(`Error handling vote: ${err}`);
            });
          }
        }
      }
    } catch (error) {
      this.logger.error(`Failed to process message: ${error}`);
    }
  }

  private connect(): void {
    this.logger.info('='.repeat(60));
    this.logger.info('🔍 Single Validator Monitor - VoteEvents Tracker');
    this.logger.info(`   Validator: ${this.validatorAddress}`);
    this.logger.info(`   Connecting to: ${this.config.wsUrl}`);
    this.logger.info('='.repeat(60));

    this.ws = new WebSocket(this.config.wsUrl);

    this.ws.on('open', () => {
      this.logger.success('🔗 Connected');
      this.reconnectAttempts = 0;
      this.subscribe();
      this.logger.info('👂 Listening for validator votes...\n');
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

    setTimeout(() => this.connect(), delay);
  }

  private startPeriodicReporting(): void {
    setInterval(() => {
      this.printSummary();
    }, 60000); // Every minute
  }

  private printSummary(): void {
    this.logger.info('\n' + '='.repeat(60));
    this.logger.info(`📊 Validator Vote Summary`);
    this.logger.info(`   ${this.validatorAddress}`);
    this.logger.info('='.repeat(60));
    this.logger.info(`Total votes: ${this.totalVotes}`);
    this.logger.info(`✅ Yes votes (events present): ${this.yesVotes}`);
    this.logger.info(`❌ No votes (empty events): ${this.noVotes}`);
    
    if (this.votes.length > 0) {
      const lastVote = this.votes[this.votes.length - 1];
      const minutesAgo = Math.floor((Date.now() - lastVote.timestamp) / 60000);
      this.logger.info(`\nLast vote: ${minutesAgo}m ago - ${lastVote.vote}`);
      this.logger.info(`   Poll: ${lastVote.pollId}`);
      this.logger.info(`   TX: https://axelarscan.io/tx/${lastVote.txHash}`);
      
      this.logger.info(`\n📋 Recent votes (last 10):`);
      this.votes.slice(-10).reverse().forEach((v, i) => {
        const ago = Math.floor((Date.now() - v.timestamp) / 60000);
        const voteEmoji = v.vote === 'Yes' ? '✅' : v.vote === 'No' ? '❌' : '❓';
        this.logger.info(`  ${i + 1}. ${voteEmoji} ${v.vote} - Poll ${v.pollId} (${ago}m ago)`);
        this.logger.info(`     Chain: ${v.chain || 'N/A'} | Events: ${v.eventsCount || 0}`);
      });
    } else {
      this.logger.info('No votes recorded yet');
    }
    
    this.logger.info('='.repeat(60) + '\n');
  }

  public start(): void {
    this.connect();

    process.on('SIGINT', () => {
      this.logger.info('\n👋 Shutting down...');
      this.printSummary();
      if (this.ws) this.ws.close();
      process.exit(0);
    });
  }
}

