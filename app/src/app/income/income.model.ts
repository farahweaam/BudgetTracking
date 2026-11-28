import { FormsModule } from '@angular/forms';

export interface Income {
  id?: string;
  source: string;
  type: string;
  amount: number;
  date: Date;
  frequency: 'One-time' | 'Weekly' | 'Monthly' | 'Yearly';
}
