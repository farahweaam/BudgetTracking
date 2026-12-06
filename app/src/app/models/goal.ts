export type GoalPriority = 'High' | 'Medium' | 'Low';

export interface Goal {
  id?: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  allocatedAmount?: number;
  deadline: string;
  priority: GoalPriority;
  createdAt?: number;
}