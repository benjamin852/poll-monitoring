/**
 * Poll Monitor - Detects poll failures on Axelar
 */

import WebSocket from 'ws';
import { Logger } from './logger';
import { Config, TendermintEvent, WebSocketMessage } from './types';

export class PollMonitor {
  private ws: WebSocket | null = null;
  private logger: Logger;
  private config: Config;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 5000;

  constructor(config: Config) {
    this.config = config;
    this.logger = new Logger(config.logFile);
  }

  private decodeAttributes(attributes: TendermintEvent['attributes']): Record<string, string> {
    const decoded: Record<string, string> = {};
    
    for (const attr of attributes) {
      try {
        const key = Buffer.from(attr.key, 'base64').toString('utf-8');
        const value = Buffer.from(attr.value, 'base64').toString('utf-8');
        decoded[key] = value;
      } catch (error) {
        // Skip malformed attributes
      }
    }
    
    return decoded;
  }

  private processPollEvent(eventType: string, attributes: Record<string, string>, blockHeight: string): void {
    const pollId = attributes.poll_id || 'N/A';
    const chain = attributes.chain || 'N/A';
    const txId = attributes.tx_id || 'N/A';

    console.log(eventType, 'the event type')
    console.log(attributes, 'the attributes')
    console.log(blockHeight, 'the block height')
    console.log(pollId, 'the poll id')
    console.log(chain, 'the chain')
    console.log(txId, 'the tx id')

    if (eventType.includes('PollFailed')) {
      this.logger.alert(`🚨 Poll Failed - ID: ${pollId}, Chain: ${chain}, TX: ${txId}, Block: ${blockHeight}`);
      this.sendAlert('poll_failed', { pollId, chain, txId, blockHeight });
    } 
    else if (eventType.includes('PollExpired')) {
      this.logger.alert(`⏰ Poll Expired - ID: ${pollId}, Chain: ${chain}, TX: ${txId}, Block: ${blockHeight}`);
      this.sendAlert('poll_expired', { pollId, chain, txId, blockHeight });
    } 
    else if (eventType.includes('PollCompleted')) {
      this.logger.info(`✅ Poll ${pollId} completed on ${chain} (Block: ${blockHeight})`);
    } 
    else if (eventType.includes('NoEventsConfirmed')) {
      this.logger.info(`ℹ️  Poll ${pollId}: No events on ${chain} (Block: ${blockHeight})`);
    } 
  }

  private sendAlert(alertType: string, data: Record<string, string>): void {
    if (this.config.alertWebhook) {
      // Add your webhook code here
    }
  }

  private async subscribe(): Promise<void> {
    if (!this.ws) return;

    const subscriptions = [
      {
        jsonrpc: '2.0',
        method: 'subscribe',
        id: '1',
        params: { query: "tm.event='Tx' AND axelar.evm.v1beta1.PollFailed.poll_id EXISTS" }
      },
      {
        jsonrpc: '2.0',
        method: 'subscribe',
        id: '2',
        params: { query: "tm.event='Tx' AND axelar.evm.v1beta1.PollExpired.poll_id EXISTS" }
      },
      {
        jsonrpc: '2.0',
        method: 'subscribe',
        id: '3',
        params: { query: "tm.event='Tx' AND axelar.evm.v1beta1.PollCompleted.poll_id EXISTS" }
      },
      {
        jsonrpc: '2.0',
        method: 'subscribe',
        id: '4',
        params: { query: "tm.event='Tx' AND axelar.evm.v1beta1.NoEventsConfirmed.poll_id EXISTS" }
      },
      {
        jsonrpc: '2.0',
        method: 'subscribe',
        id: '5',
        params: { query: "tm.event='Tx' AND axelar.evm.v1beta1.ConfirmGatewayTxsStarted.chain EXISTS" }
      }
    ];

    for (const sub of subscriptions) {
      this.ws.send(JSON.stringify(sub));
    }
  }

  private handleMessage(data: WebSocket.Data): void {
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
        const blockHeight = txResult.height;
        const events = txResult.result.events;
        
        for (const event of events) {
          const eventType = event.type;
          const attributes = this.decodeAttributes(event.attributes);
          if (eventType.includes('Poll') || eventType.includes('Confirm')) {
            this.processPollEvent(eventType, attributes, blockHeight);
          }
        }
      }
    } catch (error) {
      this.logger.error(`Failed to process message: ${error}`);
    }
  }

  private connect(): void {
    this.logger.info('='.repeat(60));
    this.logger.info('🚀 Axelar Poll Monitor');
    this.logger.info(`   Connecting to: ${this.config.wsUrl}`);
    this.logger.info('='.repeat(60));

    this.ws = new WebSocket(this.config.wsUrl);

    this.ws.on('open', () => {
      this.logger.success('🔗 Connected');
      this.reconnectAttempts = 0;
      this.subscribe();
      this.logger.info('👂 Listening for poll failures...\n');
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

  public start(): void {
    this.connect();

    process.on('SIGINT', () => {
      this.logger.info('\n👋 Shutting down...');
      if (this.ws) this.ws.close();
      process.exit(0);
    });
  }
}
