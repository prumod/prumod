export interface AlertClient {
  send(event: string): Promise<void>;
}
