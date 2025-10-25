export interface Config {
  wsUrl: string;
  logFile: string;
}

export interface PollEvent {
  type: string;
  blockHeight: string;
  attributes: Record<string, string>;
}


export interface TendermintEvent {
  type: string;
  attributes: Array<{
    key: string; 
    value: string;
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

