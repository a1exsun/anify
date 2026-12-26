export interface QuestOfferPayload {
  id: string;
  name: string;
  description: string;
  category?: 'main' | 'side';
  objectives?: Array<{ id: string; description: string } | string>;
  rewards?: Array<{ type: string; id?: string; amount: number }>;
}
