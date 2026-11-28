import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { IncomeService } from '../services/income';
import { Income as IncomeModel } from './income.model';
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

    return this.incomes
      .filter((income) => {
        const date = new Date(income.date);

        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      })
      .reduce((total, income) => total + Number(income.amount), 0);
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
