
import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectorRef
} from '@angular/core';

import { Subscription } from 'rxjs';
import { Expense } from '../models/expense';
import { ExpenseService } from '../services/expense-service';

@Component({
  selector: 'app-expenses',
  standalone: false,
  templateUrl: './expenses.html',
  styleUrl: './expenses.css'
})
export class Expenses implements OnInit, OnDestroy {

  constructor(
    private expenseService: ExpenseService,
    private cdr: ChangeDetectorRef
  ) {}

  expenses: Expense[] = [];
  private expensesSubscription!: Subscription;

  showDeleteModal = false;
  expenseToDelete: Expense | null = null;

  showExpenseModal = false;
  editingExpenseId: string | null = null;
  errorMessage = '';

  categories = [
    'Food',
    'Transportation',
    'Shopping',
    'Bills',
    'Entertainment',
    'Healthcare',
    'Education',
    'Other'
  ];

  expenseForm = {
    amount: 0,
    category: 'Food',
    customCategory: '',
    date: new Date().toISOString().split('T')[0],
    recurring: false
  };

  ngOnInit(): void {
    this.expensesSubscription = this.expenseService
      .getExpenses()
      .subscribe({
        next: (data) => {
          this.expenses = data;
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Error loading expenses:', err);
          this.errorMessage = 'Could not load expenses.';
          this.cdr.detectChanges();
        }
      });
  }

  ngOnDestroy(): void {
    this.expensesSubscription?.unsubscribe();
  }

  // Calculates how many times an expense occurs in the current month.
  private getMonthlyOccurrences(expense: Expense): number {
    const now = new Date();
    const [year, month, day] = expense.date.split('-').map(Number);

    if (
      year !== now.getFullYear() ||
      month !== now.getMonth() + 1
    ) {
      return 0;
    }

    if (!expense.recurring) {
      return 1;
    }

    const lastDayOfMonth = new Date(year, month, 0).getDate();

    return Math.floor((lastDayOfMonth - day) / 7) + 1;
  }

  private getMonthlyExpenseAmount(expense: Expense): number {
    return Number(expense.amount) *
      this.getMonthlyOccurrences(expense);
  }

  get totalExpensesThisMonth(): number {
    return this.expenses.reduce(
      (total, expense) =>
        total + this.getMonthlyExpenseAmount(expense),
      0
    );
  }

  get largestCategory(): string {
    const totals: { [category: string]: number } = {};

    this.expenses.forEach(expense => {
      const monthlyAmount = this.getMonthlyExpenseAmount(expense);

      if (monthlyAmount > 0) {
        totals[expense.category] =
          (totals[expense.category] || 0) + monthlyAmount;
      }
    });

    const entries = Object.entries(totals);

    if (entries.length === 0) {
      return 'No expenses yet';
    }

    return entries.sort((a, b) => b[1] - a[1])[0][0];
  }

  openAddExpenseModal(): void {
    this.editingExpenseId = null;
    this.errorMessage = '';

    this.expenseForm = {
      amount: 0,
      category: 'Food',
      customCategory: '',
      date: new Date().toISOString().split('T')[0],
      recurring: false
    };

    this.showExpenseModal = true;
  }

  closeExpenseModal(): void {
    this.showExpenseModal = false;
    this.editingExpenseId = null;
    this.errorMessage = '';
  }

  async saveExpense(): Promise<void> {
    this.errorMessage = '';

    const finalCategory =
      this.expenseForm.category === 'Other'
        ? this.expenseForm.customCategory.trim()
        : this.expenseForm.category;

    if (
      !this.expenseForm.amount ||
      this.expenseForm.amount <= 0 ||
      !finalCategory ||
      finalCategory.length < 2 ||
      !this.expenseForm.date
    ) {
      this.errorMessage =
        this.expenseForm.category === 'Other'
          ? 'Please enter a valid amount, custom category and date. The category must have at least 2 characters.'
          : 'Please enter a valid amount, category and date.';
      return;
    }

    const expenseToSave: Expense = {
      amount: Number(this.expenseForm.amount),
      category: finalCategory,
      date: this.expenseForm.date,
      recurring: this.expenseForm.recurring
    };

    try {
      if (this.editingExpenseId) {
        await this.expenseService.updateExpense(
          this.editingExpenseId,
          expenseToSave
        );
      } else {
        await this.expenseService.addExpense(expenseToSave);
      }

      this.closeExpenseModal();
      this.cdr.detectChanges();

    } catch (error: any) {
  console.error('Error saving expense:', error);

  this.errorMessage =
    error?.message || 'Could not save expense. Please try again.';

  this.cdr.detectChanges();
}
  }

  editExpense(expense: Expense): void {
    this.editingExpenseId = expense.id!;

    const isPredefined = this.categories.includes(expense.category);

    this.expenseForm = {
      amount: expense.amount,
      category: isPredefined ? expense.category : 'Other',
      customCategory: isPredefined ? '' : expense.category,
      date: expense.date,
      recurring: expense.recurring ?? false
    };

    this.errorMessage = '';
    this.showExpenseModal = true;
  }

  openDeleteModal(expense: Expense): void {
    this.expenseToDelete = expense;
    this.showDeleteModal = true;
  }

  closeDeleteModal(): void {
    this.showDeleteModal = false;
    this.expenseToDelete = null;
  }

  async confirmDeleteExpense(): Promise<void> {
    if (!this.expenseToDelete?.id) return;

    try {
      await this.expenseService.deleteExpense(this.expenseToDelete.id);

      this.closeDeleteModal();
      this.cdr.detectChanges();

    } catch (error) {
      console.error('Error deleting expense:', error);
      this.errorMessage = 'Could not delete this expense.';
      this.closeDeleteModal();
      this.cdr.detectChanges();
    }
  }

  formatDate(date: string): string {
    const [year, month, day] = date.split('-').map(Number);

    return new Date(year, month - 1, day).toLocaleDateString('en-EG', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }
}
