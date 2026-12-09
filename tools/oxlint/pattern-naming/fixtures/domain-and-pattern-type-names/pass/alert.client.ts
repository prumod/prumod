export interface AlertClient {
  send(event: string): Promise<void>;
}

export class PostHogAlertClient implements AlertClient {
  async send() {}
}
