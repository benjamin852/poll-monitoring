/**
 * Type definitions for Axelar poll monitoring
 */

export interface Config {
  wsUrl: string;
  logFile: string;
  alertWebhook?: string;
  alertEmail?: string;
}

export interface PollEvent {
  type: string;
  blockHeight: string;
  attributes: Record<string, string>;
}

export interface PollFailedEvent extends PollEvent {
  type: 'axelar.evm.v1beta1.PollFailed';
  attributes: {
    poll_id: string;
    chain: string;
    tx_id: string;
  };
}

export interface PollExpiredEvent extends PollEvent {
  type: 'axelar.evm.v1beta1.PollExpired';
  attributes: {
    poll_id: string;
    chain: string;
    tx_id: string;
  };
}

export interface PollCompletedEvent extends PollEvent {
  type: 'axelar.evm.v1beta1.PollCompleted';
  attributes: {
    poll_id: string;
    chain: string;
    tx_id: string;
  };
}

export interface NoEventsConfirmedEvent extends PollEvent {
  type: 'axelar.evm.v1beta1.NoEventsConfirmed';
  attributes: {
    poll_id: string;
    chain: string;
    tx_id: string;
  };
}

export interface ConfirmGatewayTxsStartedEvent extends PollEvent {
  type: 'axelar.evm.v1beta1.ConfirmGatewayTxsStarted';
  attributes: {
    chain: string;
    poll_mappings: string;
  };
}

export interface TendermintEvent {
  type: string;
  attributes: Array<{
    key: string;  // base64 encoded
    value: string;  // base64 encoded
    index: boolean;
  }>;
}

export interface WebSocketMessage {
  jsonrpc: string;
  id?: string | number;
  result?: {
    query?: string;
    data?: {
      type: string;
      value: {
        TxResult: {
          height: string;
          result: {
            events: TendermintEvent[];
          };
        };
      };
    };
  };
  error?: {
    code: number;
    message: string;
  };
}

