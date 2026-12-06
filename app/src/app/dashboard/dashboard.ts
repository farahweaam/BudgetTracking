
import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  ViewChild,
  inject,
  signal
} from '@angular/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Chart, registerables } from 'chart.js';

import {
  DashboardData,
  DashboardService
} from '../services/dashboard-service';

import { BudgetService } from '../services/budget-service';
import { Budget } from '../models/budget';
import { Expense } from '../models/expense';
import { firebaseAuth } from '../firebase.config';
import { WalletService } from '../services/wallet.service';
import { WalletSummary } from '../models/wallet';
import { Income } from '../income/income.model';
Chart.register(...registerables);

const PALETTE = [
  '#204c3e',
  '#3f7d68',
  '#2d4f43',
  '#a3cbbb',
  '#c9a227',
  '#c74747',
  '#858d89'
];

@Component({
  selector: 'app-dashboard',
  standalone: false,
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard implements AfterViewInit {

  private dashboardService = inject(DashboardService);
  private budgetService = inject(BudgetService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  @ViewChild('categoryChart')
  categoryCanvas!: ElementRef<HTMLCanvasElement>;

  @ViewChild('varianceChart')
  varianceCanvas!: ElementRef<HTMLCanvasElement>;

  @ViewChild('goalsChart')
  goalsCanvas!: ElementRef<HTMLCanvasElement>;

  private charts: Chart[] = [];

  // Store the latest dashboard data.
  private dashboardData: DashboardData | null = null;

  // Selected month displayed in the dashboard.
  selectedMonth = signal('');

  userName = signal('');
  budgets = signal<Budget[]>([]);
  hasBudget = signal(false);

  summary = signal({
    income: 0,
    allocated: 0,
    spent: 0,
    savedPct: 0
  });
  private walletService = inject(WalletService);

walletBalance = signal<WalletSummary>({
  totalIncome: 0,
  totalExpenses: 0,
  totalAllocated: 0,
  availableBalance: 0
});

private getIncomeForMonth(
  income: Income,
  targetMonth: string
): number {
  const start = new Date(income.date);
  if (Number.isNaN(start.getTime())) return 0;

  const today = new Date();
  const [year, month] = targetMonth.split('-').map(Number);

  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 0);

  // Do not count future months.
  if (monthStart > today) return 0;

  const cutoff = monthEnd < today ? monthEnd : today;

  if (start > cutoff) return 0;

  const frequency = income.frequency ?? 'One-time';

  if (frequency === 'One-time') {
    return start.getFullYear() === year &&
      start.getMonth() === month - 1
      ? Number(income.amount)
      : 0;
  }

  let occurrence = new Date(start);
  let total = 0;
  const originalDay = start.getDate();

  while (occurrence <= cutoff) {
    if (
      occurrence.getFullYear() === year &&
      occurrence.getMonth() === month - 1
    ) {
      total += Number(income.amount);
    }

    if (frequency === 'Weekly') {
      occurrence.setDate(occurrence.getDate() + 7);
    } else if (frequency === 'Monthly') {
      occurrence.setDate(1);
      occurrence.setMonth(occurrence.getMonth() + 1);

      const lastDay = new Date(
        occurrence.getFullYear(),
        occurrence.getMonth() + 1,
        0
      ).getDate();

      occurrence.setDate(Math.min(originalDay, lastDay));
    } else if (frequency === 'Yearly') {
      const originalMonth = start.getMonth();

      occurrence.setFullYear(occurrence.getFullYear() + 1);
      occurrence.setMonth(originalMonth, 1);

      const lastDay = new Date(
        occurrence.getFullYear(),
        originalMonth + 1,
        0
      ).getDate();

      occurrence.setDate(Math.min(originalDay, lastDay));
    } else {
      break;
    }
  }

  return total;
}

  // Calculate monthly expense amount, including weekly recurrence.
  private getMonthlyExpenseAmount(
    expense: Expense,
    targetMonth: string
  ): number {

    const date = expense.date ?? '';

    // Expense must belong to the selected month.
    if (date.slice(0, 7) !== targetMonth) {
      return 0;
    }

    const [year, month, day] = date.split('-').map(Number);

    // Non-recurring expense counts once.
    if (!expense.recurring) {
      return Number(expense.amount);
    }

    // Weekly recurring expense.
    const lastDayOfMonth = new Date(year, month, 0).getDate();

    const occurrences =
      Math.floor((lastDayOfMonth - day) / 7) + 1;

    return Number(expense.amount) * occurrences;
  }

  private async loadUser(): Promise<void> {
    await firebaseAuth.authStateReady();

    const u = firebaseAuth.currentUser;

    this.userName.set(
      u?.displayName || u?.email?.split('@')[0] || ''
    );
  }

  ngAfterViewInit(): void {

    this.loadUser();

    this.dashboardService
      .getData()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(d => {
        this.dashboardData = d;
        this.update(d);
      });
      this.walletService
  .getBalance()
  .pipe(takeUntilDestroyed(this.destroyRef))
  .subscribe(balance => {
    this.walletBalance.set(balance);
  });

    this.destroyRef.onDestroy(() => {
      this.charts.forEach(c => c.destroy());
    });
  }

  // Select a budget month to display.
  displayBudget(b: Budget): void {
    this.selectedMonth.set(b.month);

    if (this.dashboardData) {
      this.update(this.dashboardData);
    }
  }

  editBudget(b: Budget): void {
    this.router.navigate(
      ['/budget'],
      { queryParams: { edit: b.id } }
    );
  }

  async deleteBudget(b: Budget): Promise<void> {
    if (confirm(`Delete the ${b.month} budget?`)) {
      await this.budgetService.deleteBudget(b.id!);
    }
  }

  private update(d: DashboardData): void {

    // 1. Sort budgets, newest month first.
    const budgets = [...d.budgets].sort(
      (a, b) => b.month.localeCompare(a.month)
    );

    this.budgets.set(budgets);
    this.hasBudget.set(budgets.length > 0);

    // 2. Select the initial month.
    const now = new Date();

    const currentMonth =
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Use the current month initially, if available.
    // Otherwise use the newest available budget.
    const selectedStillExists = budgets.some(
      b => b.month === this.selectedMonth()
    );

    if (!selectedStillExists) {
      const initialMonth = budgets.some(
        b => b.month === currentMonth
      )
        ? currentMonth
        : budgets[0]?.month ?? '';

      this.selectedMonth.set(initialMonth);
    }

    const selectedMonth = this.selectedMonth();

    // 3. Get only the selected month's budget.
    const monthlyBudgets = budgets.filter(
      b => b.month === selectedMonth
    );

    // 4. Collect budget limits by category.
    const limits = new Map<
      string,
      { name: string; limit: number }
    >();

    for (const b of monthlyBudgets) {
      for (const c of b.categories) {

        const key = c.name.trim().toLowerCase();
        const cur = limits.get(key);

        limits.set(key, {
          name: cur?.name ?? c.name.trim(),
          limit: (cur?.limit ?? 0) + Number(c.limit)
        });
      }
    }

    // 5. Get expenses belonging to the selected month.
    const monthlyExpenses = d.expenses.filter(
      e => (e.date ?? '').slice(0, 7) === selectedMonth
    );

    // 6. Calculate spending by category.
    const spentBy = new Map<string, number>();

    for (const e of monthlyExpenses) {

      const key = e.category.trim().toLowerCase();

      const amount = this.getMonthlyExpenseAmount(
        e,
        selectedMonth
      );

      spentBy.set(
        key,
        (spentBy.get(key) ?? 0) + amount
      );
    }

    // 7. Combine budget and expense categories.
    const allCategoryKeys = new Set([
      ...limits.keys(),
      ...spentBy.keys()
    ]);

    const cats = [...allCategoryKeys].map(key => {

      const budgetCategory = limits.get(key);

      const expenseCategory = monthlyExpenses.find(
        e => e.category.trim().toLowerCase() === key
      );

      return {
        key,
        name:
          budgetCategory?.name ??
          expenseCategory?.category.trim() ??
          key,
        limit: budgetCategory?.limit ?? 0
      };
    });

    // 8. Calculate savings.
    const saved = d.goals.reduce(
      (s, g) => s + Number(g.currentAmount),
      0
    );

    const target = d.goals.reduce(
      (s, g) => s + Number(g.targetAmount),
      0
    );

    // 9. Update monthly summary.
    this.summary.set({

      income: d.incomes.reduce(
  (sum, income) =>
    sum + this.getIncomeForMonth(income, selectedMonth),
  0
),

      allocated: cats.reduce(
        (s, c) => s + c.limit,
        0
      ),

      spent: [...spentBy.values()].reduce(
        (s, amount) => s + amount,
        0
      ),

      savedPct: target
        ? Math.min(1, saved / target)
        : 0
    });

    // 10. Rebuild charts.
    this.charts.forEach(c => c.destroy());

    this.charts = [

      // Budget by category.
      new Chart(this.categoryCanvas.nativeElement, {
        type: 'doughnut',

        data: {
          labels: cats.map(c => c.name),

          datasets: [{
            data: cats.map(c => c.limit),
            backgroundColor: PALETTE
          }]
        },

        options: {
          responsive: true,
          maintainAspectRatio: false,

          plugins: {
            legend: {
              position: 'bottom'
            }
          }
        }
      }),

      // Budget vs spending.
      new Chart(this.varianceCanvas.nativeElement, {
        type: 'bar',

        data: {
          labels: cats.map(c => c.name),

          datasets: [
            {
              label: 'Budget',
              data: cats.map(c => c.limit),
              backgroundColor: '#a3cbbb'
            },
            {
              label: 'Spent',
              data: cats.map(c => spentBy.get(c.key) ?? 0),
              backgroundColor: '#204c3e'
            }
          ]
        },

        options: {
          responsive: true,
          maintainAspectRatio: false,

          plugins: {
            legend: {
              position: 'bottom'
            }
          }
        }
      }),

      // Savings goals progress.
      new Chart(this.goalsCanvas.nativeElement, {
        type: 'bar',

        data: {
          labels: d.goals.map(g => g.name),

          datasets: [{
            label: '% complete',

            data: d.goals.map(g =>
              g.targetAmount
                ? Math.min(
                    100,
                    Math.round(
                      (g.currentAmount / g.targetAmount) * 100
                    )
                  )
                : 0
            ),

            backgroundColor: '#204c3e'
          }]
        },

        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,

          scales: {
            x: {
              min: 0,
              max: 100
            }
          },

          plugins: {
            legend: {
              display: false
            }
          }
        }
      })

    ];
  }
}
