import { Service } from '@angular/core';
import { Injectable, NgZone, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  collection, addDoc, doc, updateDoc, deleteDoc,
  query, orderBy, onSnapshot
} from 'firebase/firestore';

import { firebaseAuth, db } from '../firebase.config';
import { Income } from '../income/income.model';

@Injectable({ providedIn: 'root' })
export class IncomeService {

  private zone = inject(NgZone);

  private get uid(): string {
    const user = firebaseAuth.currentUser;
    if (!user) throw new Error('Not logged in');
    return user.uid;
  }

  private col() {
    return collection(db, `users/${this.uid}/incomes`);
  }

  getIncomes(): Observable<Income[]> {
    return new Observable<Income[]>((sub) => {
      let unsub: () => void = () => {};
      let closed = false;

      firebaseAuth.authStateReady().then(() => {
        if (closed) return;

        const q = query(this.col(), orderBy('createdAt', 'desc'));

        unsub = onSnapshot(
          q,
          (snap) =>
            this.zone.run(() =>
              sub.next(
                snap.docs.map((d) => {
                  const data = d.data();

                  return {
                  ...data,
                  id: d.id,
                  date: (data['date'] as any)?.toDate()
                  } as Income;
                })
              )
            ),
          (err) => this.zone.run(() => sub.error(err))
        );

      }).catch((err) => sub.error(err));

      return () => {
        closed = true;
        unsub();
      };
    });
  }

  addIncome(income: Income) {
    return addDoc(this.col(), {
      ...income,
      createdAt: Date.now()
    });
  }

  updateIncome(id: string, changes: Partial<Income>) {
    return updateDoc(
      doc(db, `users/${this.uid}/incomes/${id}`),
      changes
    );
  }

}
