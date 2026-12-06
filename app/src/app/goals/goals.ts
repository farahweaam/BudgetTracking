
import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import {
  FormBuilder,
  Validators,
  AbstractControl,
  ValidationErrors
} from '@angular/forms';

import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { Goal, GoalPriority } from '../models/goal';
import { GoalService } from '../services/goal';
import { WalletService } from '../services/wallet.service';
import { WalletSummary, GoalAllocation } from '../models/wallet';

function futureDate(c: AbstractControl): ValidationErrors | null {
  if (!c.value) return null;

  const today = new Date().toISOString().slice(0, 10);
  return c.value < today ? { pastDate: true } : null;
}

@Component({
  selector: 'app-goals',
  standalone: false,
  templateUrl: './goals.html',
  styleUrl: './goals.css',
})
export class Goals implements OnInit {
  private fb = inject(FormBuilder);
  private goalService = inject(GoalService);
private cdr = inject(ChangeDetectorRef);
  goals$!: Observable<Goal[]>;
  editingId: string | null = null;
  errorMsg = '';

  showDeleteModal = false;
  goalToDelete: Goal | null = null;
  isSaving = false;

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3)]],
    targetAmount: [0, [Validators.required, Validators.min(1)]],
    
    deadline: ['', [Validators.required, futureDate]],
    priority: ['Medium' as GoalPriority, Validators.required],
  });

  ngOnInit() {
    this.goals$ = this.goalService.getGoals().pipe(
      map(goals =>
        goals
          .map(g => ({
            ...g,
            priority: g.priority ?? 'Medium'
          }))
          .sort((a, b) => {
            const priorityOrder: Record<GoalPriority, number> = {
              High: 1,
              Medium: 2,
              Low: 3
            };

            const difference =
              priorityOrder[a.priority] - priorityOrder[b.priority];

            return difference !== 0
              ? difference
              : a.deadline.localeCompare(b.deadline);
          })
      )
    );
  }

  get f() {
    return this.form.controls;
  }

  progress(g: Goal): number {
    if (!g.targetAmount) return 0;

    return Math.min(
      100,
      Math.round((g.currentAmount / g.targetAmount) * 100)
    );
  }
  private walletService = inject(WalletService);

balance$ = this.walletService.getBalance();
allocationHistory$ = this.walletService.getAllocationHistory();

allocationAmounts: Record<string, number> = {};
allocationError = '';
allocationSuccess = '';
isAllocating = false;

setAllocationAmount(goalId: string, value: string) {
  this.allocationAmounts[goalId] = Number(value);
}

async allocate(g: Goal) {
  const amount = this.allocationAmounts[g.id!] ?? 0;

  this.allocationError = '';
  this.allocationSuccess = '';

  if (!g.id || amount <= 0 || this.isAllocating) return;

  this.isAllocating = true;
  this.cdr.detectChanges();

  try {
    await this.walletService.allocateToGoal(g.id, amount);

    this.allocationSuccess =
      `Successfully allocated ${amount.toFixed(2)} to ${g.name}.`;

    this.allocationAmounts[g.id] = 0;

  } catch (error: any) {
    this.allocationError =
      error.message ?? 'Could not allocate money.';

  } finally {
    this.isAllocating = false;
    this.cdr.detectChanges();
  }
}

async release(g: Goal) {
  const amount = this.allocationAmounts[g.id!] ?? 0;

  this.allocationError = '';
  this.allocationSuccess = '';

  if (!g.id || amount <= 0 || this.isAllocating) return;

  this.isAllocating = true;
  this.cdr.detectChanges();

  try {
    await this.walletService.releaseFromGoal(g.id, amount);

    this.allocationSuccess =
      `Successfully returned ${amount.toFixed(2)} from ${g.name}.`;

    this.allocationAmounts[g.id] = 0;

  } catch (error: any) {
    this.allocationError =
      error.message ?? 'Could not return money.';

  } finally {
    this.isAllocating = false;
    this.cdr.detectChanges();
  }
}

  
async save() {
  this.errorMsg = '';

  if (this.form.invalid) {
    this.form.markAllAsTouched();
    return;
  }

  if (this.isSaving) return;

  this.isSaving = true;
  const value = this.form.getRawValue();

  try {
    if (this.editingId) {
      await this.goalService.updateGoal(
        this.editingId,
        value
      );
    } else {
      await this.goalService.addGoal({
        ...value,
        currentAmount: 0,
        allocatedAmount: 0
      });
    }

    this.reset();

  } catch (e: any) {
    console.error('Error saving goal:', e);
    this.errorMsg = e.message ?? 'Could not save goal. Please try again.';
  } finally {
    this.isSaving = false;
  }
}


  edit(g: Goal) {
  this.errorMsg = '';
  this.editingId = g.id!;

  this.form.patchValue({
    name: g.name,
    targetAmount: g.targetAmount,
    deadline: g.deadline,
    priority: g.priority ?? 'Medium'
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

  openDeleteModal(g: Goal) {
    this.goalToDelete = g;
    this.showDeleteModal = true;
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.goalToDelete = null;
  }

  async confirmDelete() {
  const goal = this.goalToDelete;
  if (!goal?.id) return;

  try {
    await this.goalService.deleteGoal(goal.id);

    if (this.editingId === goal.id) {
      this.reset();
    }

    this.closeDeleteModal();

  } catch (e) {
    console.error('Error deleting goal:', e);
    this.errorMsg = 'Could not delete this goal. Please try again.';
    this.closeDeleteModal();
  }
}

  reset() {
  this.editingId = null;
  this.errorMsg = '';

  this.form.reset({
    name: '',
    targetAmount: 0,
    deadline: '',
    priority: 'Medium'
  });
}
  
}
