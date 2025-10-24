/**
 * Configuration for Axelar Poll Monitor
 */

import { Config } from './types';
import * as path from 'path';
import * as os from 'os';

export const config: Config = {
  // Websocket URL for Axelar RPC
  wsUrl: process.env.AXELAR_WS_URL || 'wss://axelar-rpc.polkachu.com:443/websocket',
  
  // Log file location
  logFile: process.env.LOG_FILE || path.join(os.homedir(), 'axelar_poll_monitor.log'),
  
  // TODO: Slack webhook for alerts
  // alertWebhook: process.env.ALERT_WEBHOOK,
  
  // TODO: Email for alerts
  // alertEmail: process.env.ALERT_EMAIL,
};
