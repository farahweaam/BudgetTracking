
import { Component, OnInit, inject } from '@angular/core';
import {
  FormBuilder,
  FormArray,
  Validators
} from '@angular/forms';

import { Observable } from 'rxjs';
import { Budget } from '../models/budget';
import { BudgetService } from '../services/budget-service';
import { Router } from '@angular/router';

const CATEGORY_OPTIONS = [
  'Food',
  'Transportation',
  'Shopping',
  'Bills',
  'Entertainment',
  'Healthcare',
  'Education',
  'Other'
];

@Component({
  selector: 'app-budget-form',
  standalone: false,
  templateUrl: './budget-form.html',
  styleUrl: './budget-form.css',
})
export class BudgetForm implements OnInit {
  private fb = inject(FormBuilder);
  private budgetService = inject(BudgetService);
  private router = inject(Router);

  categoryOptions = CATEGORY_OPTIONS;

  budgets$!: Observable<Budget[]>;
  editingId: string | null = null;
  errorMsg = '';

  form = this.fb.nonNullable.group({
    month: ['', Validators.required],
    categories: this.fb.array([
      this.newCategory('Food', 0)
    ])
  });
getBudgetTotal(b: Budget): number {
  return b.categories.reduce(
    (sum, category) => sum + Number(category.limit || 0),
    0
  );
}
  ngOnInit(): void {
    this.budgets$ = this.budgetService.getBudgets();
  }

  get f() {
    return this.form.controls;
  }

  get categories() {
    return this.form.controls.categories;
  }

  get totalLimits(): number {
    return this.categories.controls.reduce(
      (sum, c) => sum + (Number(c.value.limit) || 0),
      0
    );
  }

  newCategory(name = 'Food', limit = 0) {
    const isCustom = !CATEGORY_OPTIONS.includes(name);

    return this.fb.nonNullable.group({
      category: [
        isCustom ? 'Other' : name,
        Validators.required
      ],
      customName: [
        isCustom ? name : '',
        isCustom
          ? [Validators.required, Validators.minLength(2)]
          : []
      ],
      limit: [
        limit,
        [Validators.required, Validators.min(0)]
      ]
    });
  }

  onCategoryChange(i: number): void {
    const row = this.categories.at(i);
    const customName = row.controls.customName;

    if (row.controls.category.value === 'Other') {
      customName.setValidators([
        Validators.required,
        Validators.minLength(2)
      ]);
    } else {
      customName.clearValidators();
      customName.setValue('');
    }

    customName.updateValueAndValidity();
  }

  addCategory(): void {
    this.categories.push(this.newCategory());
  }

  removeCategory(i: number): void {
    if (this.categories.length > 1) {
      this.categories.removeAt(i);
    }
  }

  async save(): Promise<void> {
    this.errorMsg = '';

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();

    const budgetToSave: Budget = {
      month: value.month,
      categories: value.categories.map(c => ({
        name: c.category === 'Other'
          ? c.customName.trim()
          : c.category,
        limit: Number(c.limit)
      }))
    };

    try {
      if (this.editingId) {
        await this.budgetService.updateBudget(
          this.editingId,
          budgetToSave
        );
      } else {
        await this.budgetService.addBudget(budgetToSave);
      }

      this.reset();
      this.router.navigate(['/dashboard']);

    } catch (e: any) {
      console.error('Error saving budget:', e);
      this.errorMsg = e.message ?? 'Something went wrong';
    }
  }

  edit(b: Budget): void {
    this.editingId = b.id!;

    this.form.patchValue({
      month: b.month
    });

    this.categories.clear();

    b.categories.forEach(c => {
      this.categories.push(
        this.newCategory(c.name, c.limit)
      );
    });
  }

  async remove(b: Budget): Promise<void> {
    if (confirm(`Delete the ${b.month} budget?`)) {
      await this.budgetService.deleteBudget(b.id!);
    }
  }

  reset(): void {
    this.editingId = null;

    this.form.reset({
      month: ''
    });

    this.categories.clear();
    this.categories.push(this.newCategory('Food', 0));
  }
}
