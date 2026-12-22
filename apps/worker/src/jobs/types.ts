export interface Job {
  name: string;
  cron: string;
  run: () => Promise<void>;
}
