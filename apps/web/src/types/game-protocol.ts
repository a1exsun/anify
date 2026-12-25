export interface QuestOfferPayload {
  id: string;
  name: string;
  description: string;
  category?: 'main' | 'side';
  giver?: string;
  location?: string;
  campaignId?: string;
  objectives?: Array<{ id: string; description: string } | string>;
  rewards?: Array<{ type: string; id?: string; amount: number }>;
  completionConditions: Array<{
    type: string;
    target: string;
    operator?: string;
    value?: number;
    count?: number;
  }>;
}
