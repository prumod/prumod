export interface AlertClient {
  send(event: string): Promise<void>;
}

export class PostHogAlerts implements AlertClient {
  async send() {}
}
