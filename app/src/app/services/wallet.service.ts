import { Injectable, NgZone, inject } from '@angular/core';
import {
  collection,
  doc,
  onSnapshot,
  getDocs,
  runTransaction,
  setDoc,
  query,
  orderBy
} from 'firebase/firestore';

import { Observable } from 'rxjs';
import { firebaseAuth, db } from '../firebase.config';
import { WalletSummary, GoalAllocation } from '../models/wallet';
import { getDoc } from 'firebase/firestore';
import { Expense } from '../models/expense';
@Injectable({ providedIn: 'root' })
export class WalletService {
  private zone = inject(NgZone);

  private get uid(): string {
    const user = firebaseAuth.currentUser;

    if (!user) {
      throw new Error('Not logged in');
    }

    return user.uid;
  }

  private userPath() {
    return `users/${this.uid}`;
  }

  private walletRef() {
    return doc(db, `${this.userPath()}/wallet/state`);
  }

  private incomeCollection() {
    return collection(db, `${this.userPath()}/incomes`);
  }

  private expenseCollection() {
    return collection(db, `${this.userPath()}/expenses`);
  }

  private allocationCollection() {
    return collection(db, `${this.userPath()}/goalAllocations`);
  }

  private goalRef(goalId: string) {
    return doc(db, `${this.userPath()}/goals/${goalId}`);
  }

  private toDate(value: any): Date | null {
    if (!value) return null;

    if (value instanceof Date) {
      return value;
    }

    if (typeof value.toDate === 'function') {
      return value.toDate();
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? null : date;
  }

  // Count actual recurring income payments up to today.
  private countIncomeOccurrences(
    start: Date,
    frequency: string,
    today: Date
  ): number {
    if (start > today) return 0;

    if (frequency === 'One-time') return 1;

    let count = 0;
    const current = new Date(start);

    while (current <= today) {
      count++;

      if (frequency === 'Weekly') {
        current.setDate(current.getDate() + 7);
      } else if (frequency === 'Monthly') {
        const originalDay = start.getDate();

        current.setMonth(current.getMonth() + 1, 1);

        const lastDay = new Date(
          current.getFullYear(),
          current.getMonth() + 1,
          0
        ).getDate();

        current.setDate(Math.min(originalDay, lastDay));
      } else if (frequency === 'Yearly') {
        const originalMonth = start.getMonth();
        const originalDay = start.getDate();

        current.setFullYear(current.getFullYear() + 1);

        // Handle February 29 and other month-end cases.
        if (current.getMonth() !== originalMonth) {
          current.setDate(0);
        }

        if (current.getDate() !== originalDay) {
          const lastDay = new Date(
            current.getFullYear(),
            originalMonth + 1,
            0
          ).getDate();

          current.setMonth(originalMonth, Math.min(originalDay, lastDay));
        }
      } else {
        break;
      }
    }

    return count;
  }

  private countWeeklyExpenseOccurrences(
    start: Date,
    today: Date
  ): number {
    if (start > today) return 0;

    const days = Math.floor(
      (today.getTime() - start.getTime()) / 86400000
    );

    return Math.floor(days / 7) + 1;
  }

  private calculateCashFlow(
    incomes: any[],
    expenses: any[]
  ): { income: number; expenses: number } {
    const today = new Date();

    let totalIncome = 0;
    let totalExpenses = 0;

    for (const income of incomes) {
      const date = this.toDate(income.date);

      if (!date) continue;

      const occurrences = this.countIncomeOccurrences(
        date,
        income.frequency ?? 'One-time',
        today
      );

      totalIncome += Number(income.amount || 0) * occurrences;
    }

    for (const expense of expenses) {
      const date = this.toDate(expense.date);

      if (!date) continue;

      const occurrences = expense.recurring
        ? this.countWeeklyExpenseOccurrences(date, today)
        : date <= today ? 1 : 0;

      totalExpenses += Number(expense.amount || 0) * occurrences;
    }

    return {
      income: totalIncome,
      expenses: totalExpenses
    };
  }

  // Listen to the live available balance.
  getBalance(): Observable<WalletSummary> {
    return new Observable<WalletSummary>((sub) => {
      let unsubscribers: (() => void)[] = [];
      let closed = false;

      firebaseAuth.authStateReady().then(() => {
        if (closed) return;

        let incomes: any[] = [];
        let expenses: any[] = [];
        let totalAllocated = 0;

        const emit = () => {
          const cashFlow = this.calculateCashFlow(
            incomes,
            expenses
          );

          this.zone.run(() => {
            sub.next({
              totalIncome: cashFlow.income,
              totalExpenses: cashFlow.expenses,
              totalAllocated,
              availableBalance:
                cashFlow.income -
                cashFlow.expenses -
                totalAllocated
            });
          });
        };

        unsubscribers.push(
          onSnapshot(this.incomeCollection(), (snap) => {
            incomes = snap.docs.map(d => d.data());
            emit();
          }, err => sub.error(err))
        );

        unsubscribers.push(
          onSnapshot(this.expenseCollection(), (snap) => {
            expenses = snap.docs.map(d => d.data());
            emit();
          }, err => sub.error(err))
        );

        unsubscribers.push(
          onSnapshot(this.walletRef(), (snap) => {
            totalAllocated = Number(
              snap.data()?.['totalAllocated'] ?? 0
            );
            emit();
          }, err => sub.error(err))
        );
      }).catch(err => sub.error(err));

      return () => {
        closed = true;
        unsubscribers.forEach(unsub => unsub());
      };
    });
  }

  // Get the latest cash flow before attempting an allocation.
  private async getCurrentCashFlow() {
    const [incomeSnap, expenseSnap] = await Promise.all([
      getDocs(this.incomeCollection()),
      getDocs(this.expenseCollection())
    ]);

    return this.calculateCashFlow(
      incomeSnap.docs.map(d => d.data()),
      expenseSnap.docs.map(d => d.data())
    );
  }


  async validateExpense(
    newExpense: Expense,
    excludeExpenseId?: string
  ): Promise<void> {

    const [incomeSnap, expenseSnap, walletSnap] =
      await Promise.all([
        getDocs(this.incomeCollection()),
        getDocs(this.expenseCollection()),
        getDoc(this.walletRef())
      ]);

    // Exclude the old version when editing an expense.
    const existingExpenses = expenseSnap.docs
      .filter(d => d.id !== excludeExpenseId)
      .map(d => d.data());

    // Include the new expense in the calculation.
    const updatedExpenses = [
      ...existingExpenses,
      newExpense
    ];

    const cashFlow = this.calculateCashFlow(
      incomeSnap.docs.map(d => d.data()),
      updatedExpenses
    );

    const totalAllocated = Number(
      walletSnap.data()?.['totalAllocated'] ?? 0
    );

    const availableAfterExpense =
      cashFlow.income -
      cashFlow.expenses -
      totalAllocated;

    if (availableAfterExpense < -0.005) {
      const currentAvailable =
        cashFlow.income -
        this.calculateCashFlow(
          incomeSnap.docs.map(d => d.data()),
          existingExpenses
        ).expenses -
        totalAllocated;

      throw new Error(
        `Not enough money for this expense. ` +
        `Your available balance is EGP ${Math.max(0, currentAvailable).toFixed(2)}.`
      );
    }
  }


  async allocateToGoal(
    goalId: string,
    amount: number
  ): Promise<void> {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Enter a valid amount greater than zero.');
    }

    const cashFlow = await this.getCurrentCashFlow();

    const walletRef = this.walletRef();
    const goalRef = this.goalRef(goalId);
    const allocationRef = doc(this.allocationCollection());

    await runTransaction(db, async (transaction) => {
      const [walletSnap, goalSnap] = await Promise.all([
        transaction.get(walletRef),
        transaction.get(goalRef)
      ]);

      if (!goalSnap.exists()) {
        throw new Error('Goal not found.');
      }

      const totalAllocated = Number(
        walletSnap.data()?.['totalAllocated'] ?? 0
      );

      const availableBalance =
        cashFlow.income -
        cashFlow.expenses -
        totalAllocated;

      if (amount > availableBalance) {
        throw new Error(
          `Not enough available balance. You can allocate up to ${availableBalance.toFixed(2)}.`
        );
      }

      const goal = goalSnap.data();

      const currentAmount = Number(goal['currentAmount'] ?? 0);
      const targetAmount = Number(goal['targetAmount'] ?? 0);
      const allocatedAmount = Number(goal['allocatedAmount'] ?? 0);

      if (currentAmount + amount > targetAmount) {
        throw new Error(
          'This allocation exceeds the goal target amount.'
        );
      }

      transaction.update(goalRef, {
        currentAmount: currentAmount + amount,
        allocatedAmount: allocatedAmount + amount
      });

      transaction.set(walletRef, {
        totalAllocated: totalAllocated + amount,
        updatedAt: Date.now()
      }, { merge: true });

      transaction.set(allocationRef, {
        goalId,
        goalName: goal['name'],
        amount,
        type: 'allocate',
        date: new Date().toISOString().slice(0, 10),
        createdAt: Date.now()
      });
    });
  }

  async releaseFromGoal(
    goalId: string,
    amount: number
  ): Promise<void> {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Enter a valid amount greater than zero.');
    }

    const walletRef = this.walletRef();
    const goalRef = this.goalRef(goalId);
    const allocationRef = doc(this.allocationCollection());

    await runTransaction(db, async (transaction) => {
      const [walletSnap, goalSnap] = await Promise.all([
        transaction.get(walletRef),
        transaction.get(goalRef)
      ]);

      if (!goalSnap.exists()) {
        throw new Error('Goal not found.');
      }

      const wallet = walletSnap.data();
      const goal = goalSnap.data();

      const totalAllocated = Number(
        wallet?.['totalAllocated'] ?? 0
      );

      const allocatedAmount = Number(
        goal['allocatedAmount'] ?? 0
      );

      const currentAmount = Number(
        goal['currentAmount'] ?? 0
      );

      if (amount > allocatedAmount) {
        throw new Error(
          'You cannot return more than the amount allocated through this system.'
        );
      }

      transaction.update(goalRef, {
        currentAmount: currentAmount - amount,
        allocatedAmount: allocatedAmount - amount
      });

      transaction.set(walletRef, {
        totalAllocated: Math.max(0, totalAllocated - amount),
        updatedAt: Date.now()
      }, { merge: true });

      transaction.set(allocationRef, {
        goalId,
        goalName: goal['name'],
        amount,
        type: 'release',
        date: new Date().toISOString().slice(0, 10),
        createdAt: Date.now()
      });
    });
  }

  // Read allocation history, newest first.
  getAllocationHistory(): Observable<GoalAllocation[]> {
    return new Observable<GoalAllocation[]>((sub) => {
      let unsubscribe = () => {};

      firebaseAuth.authStateReady().then(() => {
        const q = query(
          this.allocationCollection(),
          orderBy('createdAt', 'desc')
        );

        unsubscribe = onSnapshot(q, (snap) => {
          this.zone.run(() => {
            sub.next(
              snap.docs.map(d => ({
                id: d.id,
                ...d.data()
              }) as GoalAllocation)
            );
          });
        }, err => sub.error(err));
      }).catch(err => sub.error(err));

      return () => unsubscribe();
    });
  }
}