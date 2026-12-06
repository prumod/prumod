export interface Alerts {
  send(event: string): Promise<void>;
}
