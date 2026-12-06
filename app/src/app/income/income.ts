import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { IncomeService } from '../services/income';
import { Income as IncomeModel } from '../models/income';
import { addDoc, collection } from 'firebase/firestore';
import { db } from '../firebase.config';

@Component({
  selector: 'app-income',
  standalone: false,
  styleUrl: './income.css',
  templateUrl: './income.html',
})
export class Income implements OnInit {
  constructor(
    private incomeService: IncomeService,
    private cdr: ChangeDetectorRef,
  ) {}

  showIncomeModal = false;

  incomes: IncomeModel[] = [];
  editingIncomeId: string | null = null;

  ngOnInit() {
    this.incomeService.getIncomes().subscribe({
      next: (data) => {
        this.incomes = data;
        this.cdr.detectChanges();
      },
      error: (err) => console.error(err),
    });
  }

  testFirebase() {
    addDoc(collection(db, 'test'), {
      message: 'Firebase is working!',
      createdAt: new Date(),
    })
      .then(() => alert('Firestore is working!'))
      .catch((error) => {
        console.error(error);
        alert('Firestore error: ' + error.message);
      });
  }

  saveIncome(income: {
    source: string;
    amount: number;
    type: string;
    date: string;
    frequency: 'One-time' | 'Weekly' | 'Monthly' | 'Yearly';
  }) {
    const incomeToSave: IncomeModel = {
      ...income,
      date: new Date(income.date),
    };
    const saveOperation = this.editingIncomeId
      ? this.incomeService.updateIncome(this.editingIncomeId, incomeToSave)
      : this.incomeService.addIncome(incomeToSave);

    saveOperation
      .then(() => {
        //alert("in")
        this.editingIncomeId = null;
        this.closeIncomeModal();

        this.incomeForm = {
          source: '',
          amount: 0,
          type: 'Salary',
          date: '',
          frequency: 'One-time',
        };
        this.cdr.detectChanges();
      })
      .catch((error) => {
        console.error('Error adding income:', error);
        alert('Failed to save income: ' + error.message);
      });
  }
  openAddIncomeModal() {
    this.showIncomeModal = true;
  }

  closeIncomeModal() {
    this.showIncomeModal = false;
  }

  alertTest() {
    alert('Angular is responding!');
  }

  incomeForm = {
    source: '',
    amount: 0,
    type: 'Salary',
    date: '',
    frequency: 'One-time' as 'One-time' | 'Weekly' | 'Monthly' | 'Yearly',
  };

  get predictedMonthlyIncome(): number {
    const now = new Date();

    const monthlyTotals = [0, 0, 0];

    this.incomes.forEach((income) => {
      const date = new Date(income.date);

      const monthsAgo =
        (now.getFullYear() - date.getFullYear()) * 12 + (now.getMonth() - date.getMonth());

      if (monthsAgo >= 1 && monthsAgo <= 3) {
        monthlyTotals[3 - monthsAgo] += Number(income.amount);
      }
    });

    return monthlyTotals.reduce((sum, amount) => sum + amount, 0) / 3;
  }

 get totalIncomeThisMonth(): number {
  const now = new Date();
  const currentMonth =
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  return this.incomes.reduce((total, income) => {
    const start = new Date(income.date);

    if (Number.isNaN(start.getTime()) || start > now) {
      return total;
    }

    const frequency = income.frequency ?? 'One-time';

    if (frequency === 'One-time') {
      return start.getFullYear() === now.getFullYear() &&
        start.getMonth() === now.getMonth()
        ? total + Number(income.amount)
        : total;
    }

    let occurrence = new Date(start);
    const originalDay = start.getDate();

    while (occurrence <= now) {
      const occurrenceMonth =
        `${occurrence.getFullYear()}-${String(occurrence.getMonth() + 1).padStart(2, '0')}`;

      if (occurrenceMonth === currentMonth) {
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
  }, 0);
}

  editIncome(income: IncomeModel) {
    this.editingIncomeId = income.id!;
    this.incomeForm = {
      source: income.source,
      amount: income.amount,
      type: income.type,
      date: new Date(income.date).toISOString().split('T')[0],
      frequency: income.frequency,
    };

    this.showIncomeModal = true;
  }
}
