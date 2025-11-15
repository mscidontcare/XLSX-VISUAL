export interface TripEvent {
  id: number;
  startDate: Date;
  endDate: Date;
  km: number;
  from: string;
  to: string;
  carrier: string;
  driver: string;
}
