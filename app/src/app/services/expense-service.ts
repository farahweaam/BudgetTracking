
import { Injectable, NgZone, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  collection,
  addDoc,
  doc,
  getDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  onSnapshot
} from 'firebase/firestore';

import { firebaseAuth, db } from '../firebase.config';
import { Expense } from '../models/expense';
import { WalletService } from './wallet.service';

@Injectable({
  providedIn: 'root'
})
export class ExpenseService {

  private zone = inject(NgZone);
  private walletService = inject(WalletService);

  private get uid(): string {
    const user = firebaseAuth.currentUser;

    if (!user) {
      throw new Error('Not logged in');
    }

    return user.uid;
  }

  private col() {
    return collection(db, `users/${this.uid}/expenses`);
  }

  getExpenses(): Observable<Expense[]> {
    return new Observable<Expense[]>((sub) => {

      let unsub: () => void = () => {};
      let closed = false;

      firebaseAuth.authStateReady().then(() => {
        if (closed) return;

        const q = query(
          this.col(),
          orderBy('createdAt', 'desc')
        );

        unsub = onSnapshot(
          q,
          (snap) => this.zone.run(() => {
            sub.next(
              snap.docs.map((d) => ({
                ...d.data(),
                id: d.id
              } as Expense))
            );
          }),
          (err) => this.zone.run(() => sub.error(err))
        );

      }).catch((err) => sub.error(err));

      return () => {
        closed = true;
        unsub();
      };
    });
  }

  // Validate the available balance before adding.
  async addExpense(expense: Expense) {
    await this.walletService.validateExpense(expense);

    return addDoc(this.col(), {
      ...expense,
      createdAt: Date.now()
    });
  }

  // Validate the replacement before updating.
  async updateExpense(id: string, changes: Partial<Expense>) {
    const existing = await this.getExpenseById(id);

    if (!existing) {
      throw new Error('Expense not found.');
    }

    const updatedExpense: Expense = {
      ...existing,
      ...changes
    };

    await this.walletService.validateExpense(
      updatedExpense,
      id
    );

    return updateDoc(
      doc(db, `users/${this.uid}/expenses/${id}`),
      changes
    );
  }

  private async getExpenseById(id: string): Promise<Expense | null> {
  const snapshot = await getDoc(
    doc(db, `users/${this.uid}/expenses/${id}`)
  );

  if (!snapshot.exists()) return null;

  return {
    ...snapshot.data(),
    id: snapshot.id
  } as Expense;
}

  deleteExpense(id: string) {
    return deleteDoc(
      doc(db, `users/${this.uid}/expenses/${id}`)
    );
  }
}
