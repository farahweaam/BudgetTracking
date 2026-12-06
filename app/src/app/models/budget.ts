
export interface BudgetCategory {
  name: string;
  limit: number;
}

export interface Budget {
  id?: string;
  month: string; // YYYY-MM
  categories: BudgetCategory[];

  // Legacy field: kept only for compatibility with old Firestore documents.
  totalIncome?: number;

  createdAt?: number;
}
