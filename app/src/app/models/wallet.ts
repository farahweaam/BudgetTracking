export interface WalletSummary {
  totalIncome: number;
  totalExpenses: number;
  totalAllocated: number;
  availableBalance: number;
}

export interface GoalAllocation {
  id?: string;
  goalId: string;
  goalName: string;
  amount: number;
  type: 'allocate' | 'release';
  date: string;
  createdAt: number;
}