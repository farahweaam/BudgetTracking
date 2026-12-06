import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { Subscription } from 'rxjs';
import { IncomeService } from '../services/income';
import { ExpenseService } from '../services/expense-service';
import { Expense } from '../models/expense';
import { GoalService } from '../services/goal';
import { Goal } from '../models/goal';
import { BudgetService } from '../services/budget-service';
import { Budget, BudgetCategory } from '../models/budget';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Income } from '../models/income';

interface CategoryReport {
  name: string;
  plannedAmount: number;
  actualAmount: number;
  spentPercentage: number;
  progressWidth: number;
  variance: number;
}

@Component({
  selector: 'app-reporting',
  standalone: false,
  styleUrl: './reporting.css',
  templateUrl: './reporting.html',
})
export class Reporting {
  totalIncome = 0;
  totalExpenses = 0;
  netCashFlow = 0;
  totalSavings = 0;
  goals: Goal[] = [];
  categoryReports: CategoryReport[] = [];

  private budgets: Budget[] = [];
  private expenses: Expense[] = [];
  private incomes: Income[] = [];

  showReportModal = false;

  currentMonth = new Date().toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  private goalSubscription?: Subscription;
  private expenseSubscription?: Subscription;
  private incomeSubscription?: Subscription;
  private budgetSubscription?: Subscription;

  constructor(
    private incomeService: IncomeService,
    private expenseService: ExpenseService,
    private goalService: GoalService,
    private cdr: ChangeDetectorRef,
    private budgetService: BudgetService,
  ) {}

  ngOnInit(): void {
    this.loadIncome();
    this.loadExpenses();
    this.loadGoals();
    this.loadBudgets();
  }

  openReportModal(): void {
    this.showReportModal = true;
  }

  closeReportModal(): void {
    this.showReportModal = false;
  }

  loadIncome(): void {
    this.incomeSubscription = this.incomeService.getIncomes().subscribe({
      next: (incomes) => {
        this.incomes = incomes;
        const now = new Date();

        const total = incomes
          .filter((income) => {
            const date = income.date;

            return (
              date instanceof Date &&
              date.getMonth() === now.getMonth() &&
              date.getFullYear() === now.getFullYear()
            );
          })
          .reduce((sum, income) => sum + Number(income.amount), 0);

        this.totalIncome = total;
        this.cdr.detectChanges();
      },
      error: (error) => console.error('Error loading incomes:', error),
    });
  }

  loadExpenses(): void {
    this.expenseSubscription = this.expenseService.getExpenses().subscribe({
      next: (expenses: Expense[]) => {
        this.expenses = expenses;
        const now = new Date();

        this.totalExpenses = expenses
          .filter((expense) => {
            const [year, month] = expense.date.split('-').map(Number);

            return year === now.getFullYear() && month === now.getMonth() + 1;
          })
          .reduce((sum, expense) => sum + Number(expense.amount), 0);

        this.netCashFlow = this.totalIncome - this.totalExpenses;

        this.cdr.detectChanges();
      },
      error: (error) => console.error('Error loading expenses:', error),
    });
  }

  loadGoals(): void {
    this.goalSubscription = this.goalService.getGoals().subscribe({
      next: (goals) => {
        this.goals = goals;

        this.totalSavings = goals.reduce((sum, goal) => sum + Number(goal.currentAmount || 0), 0);

        this.cdr.detectChanges();
      },
      error: (error) => console.error('Error loading goals:', error),
    });
  }

  loadBudgets(): void {
    this.budgetSubscription = this.budgetService.getBudgets().subscribe({
      next: (budgets) => {
        this.budgets = budgets;

        this.updatePlanVsReality();
      },
      error: (error) => console.error('Error loading budgets:', error),
    });
  }

  updatePlanVsReality(): void {
    const now = new Date();

    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Find this month's budget
    const currentBudget = this.budgets.find((budget) => budget.month === currentMonthKey);

    if (!currentBudget) {
      this.categoryReports = [];
      this.cdr.detectChanges();
      return;
    }

    this.categoryReports = currentBudget.categories.map((category: BudgetCategory) => {
      // Calculate actual spending for this category
      const actualAmount = this.expenses
        .filter(
          (expense) =>
            expense.category === category.name && expense.date.startsWith(currentMonthKey),
        )
        .reduce((sum, expense) => sum + Number(expense.amount), 0);

      const spentPercentage = category.limit > 0 ? (actualAmount / category.limit) * 100 : 0;

      return {
        name: category.name,
        plannedAmount: category.limit,
        actualAmount,
        spentPercentage,
        progressWidth: Math.min(spentPercentage, 100),
        variance: category.limit - actualAmount,
      };
    });

    this.cdr.detectChanges();
  }

  generatePDF(): void {
    const doc = new jsPDF();

    const now = new Date();

    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Get current month's income
    const monthlyIncome = this.incomes
      .filter(
        (income) =>
          income.date instanceof Date &&
          income.date.getFullYear() === now.getFullYear() &&
          income.date.getMonth() === now.getMonth(),
      )
      .reduce((sum, income) => sum + Number(income.amount), 0);

    // Get current month's expenses
    const monthlyExpenses = this.expenses
      .filter((expense) => expense.date.startsWith(monthKey))
      .reduce((sum, expense) => sum + Number(expense.amount), 0);

    const netCashFlow = monthlyIncome - monthlyExpenses;

    // PDF heading
    doc.setFontSize(20);
    doc.setTextColor(32, 63, 52);
    doc.text('Monthly Financial Report', 14, 20);

    doc.setFontSize(11);
    doc.setTextColor(120, 120, 120);
    doc.text(this.currentMonth, 14, 29);

    // Summary
    autoTable(doc, {
      startY: 38,
      head: [['Financial Summary', 'Amount (EGP)']],
      body: [
        ['Total Income', monthlyIncome.toFixed(2)],
        ['Total Expenses', monthlyExpenses.toFixed(2)],
        ['Net Cash Flow', netCashFlow.toFixed(2)],
      ],
      theme: 'grid',
      headStyles: { fillColor: [32, 85, 65] },
    });

    // Plan vs Reality
    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 12,
      head: [['Category', 'Planned (EGP)', 'Actual (EGP)', 'Spent %']],
      body: this.categoryReports.map((category) => [
        category.name,
        category.plannedAmount.toFixed(2),
        category.actualAmount.toFixed(2),
        `${category.spentPercentage.toFixed(0)}%`,
      ]),
      theme: 'grid',
      headStyles: { fillColor: [32, 85, 65] },
    });

    // Savings goals
    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 12,
      head: [['Savings Goal', 'Current Amount (EGP)', 'Target (EGP)', 'Progress']],
      body: this.goals.map((goal) => [
        goal.name,
        Number(goal.currentAmount).toFixed(2),
        Number(goal.targetAmount).toFixed(2),
        goal.targetAmount > 0
          ? `${((goal.currentAmount / goal.targetAmount) * 100).toFixed(0)}%`
          : '0%',
      ]),
      theme: 'grid',
      headStyles: { fillColor: [32, 85, 65] },
    });

    // Download
    doc.save(`Financial-Report-${monthKey}.pdf`);

    this.closeReportModal();
  }

  ngOnDestroy(): void {
    this.incomeSubscription?.unsubscribe();
    this.expenseSubscription?.unsubscribe();
    this.budgetSubscription?.unsubscribe();
  }
}
