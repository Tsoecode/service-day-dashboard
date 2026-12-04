import { HttpErrorResponse } from '@angular/common/http';
import { Component, ChangeDetectionStrategy } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { combineLatest, map } from 'rxjs';
import {
  Activity,
  ActivityInput,
  SERVICE_TYPES,
  getStatus,
  toLocalInput,
} from '../../../core/models';
import {
  ActivityService,
  ClockService,
  SearchService,
  ToastService,
} from '../../../core/services';

/** Cut-off must be before start, and start before end. */
function scheduleValidator(group: AbstractControl): ValidationErrors | null {
  const v = group.value;
  const [s, e, c] = [v.startAt, v.endAt, v.cutoffAt].map((x: string) =>
    x ? new Date(x).getTime() : NaN,
  );
  const errors: ValidationErrors = {};
  if (!isNaN(s) && !isNaN(e) && e <= s) errors['endBeforeStart'] = true;
  if (!isNaN(s) && !isNaN(c) && c >= s) errors['cutoffAfterStart'] = true;
  return Object.keys(errors).length ? errors : null;
}

/**
 * Provides the manage ngos feature for the application.
 */
@Component({
  standalone: false,
  selector: 'app-manage-ngos',
  templateUrl: './manage-ngos.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './manage-ngos.component.scss',
})
export class ManageNgosComponent {
  readonly types = SERVICE_TYPES;
  readonly getStatus = getStatus;
  editing: Activity | null = null;
  formOpen = false;
  deleting: Activity | null = null;
  saving = false;
  serverError = '';

  readonly form = this.fb.nonNullable.group(
    {
      ngoName: ['', [Validators.required, Validators.maxLength(80)]],
      title: ['', [Validators.required, Validators.maxLength(100)]],
      serviceType: ['', Validators.required],
      description: ['', [Validators.required, Validators.maxLength(500)]],
      imageUrl: [''],
      location: ['', Validators.required],
      startAt: ['', Validators.required],
      endAt: ['', Validators.required],
      cutoffAt: ['', Validators.required],
      maxParticipants: [
        10,
        [Validators.required, Validators.min(1), Validators.max(1000)],
      ],
    },
    { validators: scheduleValidator },
  );

  readonly vm$ = combineLatest([
    this.activities.activities$,
    this.clock.now$,
    this.search.term$,
  ]).pipe(
    map(([activities, now, term]) => ({
      now,
      rows: activities.filter(
        (a) =>
          !term ||
          `${a.title} ${a.ngoName} ${a.location} ${a.serviceType}`
            .toLowerCase()
            .includes(term),
      ),
    })),
  );

  /**
   * Creates this class and sets up its dependencies.
   */
  constructor(
    private fb: FormBuilder,
    private activities: ActivityService,
    private clock: ClockService,
    private search: SearchService,
    private toast: ToastService,
  ) {}

  /**
   * Checks whether the named form control currently has validation errors.
   */
  invalid(name: string): boolean {
    const c = this.form.get(name)!;
    return c.invalid && (c.touched || c.dirty);
  }

  /**
   * Loads the selected image file and prepares it for the activity form.
   */
  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.serverError = 'Choose an image file.';
      input.value = '';
      return;
    }
    if (file.size > 1024 * 1024) {
      this.serverError = 'Image must be 1 MB or smaller.';
      input.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      this.form.controls.imageUrl.setValue(String(reader.result));
      this.serverError = '';
    };
    reader.onerror = () => {
      this.serverError = 'Unable to read this image.';
    };
    reader.readAsDataURL(file);
  }

  /**
   * Clears the selected activity image.
   */
  removeImage(): void {
    this.form.controls.imageUrl.setValue('');
  }

  /**
   * Opens a blank form for creating an activity.
   */
  openCreate(): void {
    this.editing = null;
    this.serverError = '';
    const start = new Date(Date.now() + 14 * 86400_000);
    start.setHours(9, 0, 0, 0);
    const end = new Date(start.getTime() + 4 * 3600_000);
    const cutoff = new Date(start.getTime() - 3 * 86400_000);
    this.form.reset({
      ngoName: '',
      title: '',
      serviceType: '',
      description: '',
      imageUrl: '',
      location: '',
      maxParticipants: 10,
      startAt: toLocalInput(start.toISOString()),
      endAt: toLocalInput(end.toISOString()),
      cutoffAt: toLocalInput(cutoff.toISOString()),
    });
    this.formOpen = true;
  }

  /**
   * Opens the activity form populated with the selected activity.
   */
  openEdit(a: Activity): void {
    this.editing = a;
    this.serverError = '';
    this.form.reset({
      ngoName: a.ngoName,
      title: a.title,
      serviceType: a.serviceType,
      description: a.description,
      imageUrl: a.imageUrl ?? '',
      location: a.location,
      startAt: toLocalInput(a.startAt),
      endAt: toLocalInput(a.endAt),
      cutoffAt: toLocalInput(a.cutoffAt),
      maxParticipants: a.maxParticipants,
    });
    this.formOpen = true;
  }

  /**
   * Validates and saves the activity form.
   */
  save(): void {
    this.serverError = '';
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const input: ActivityInput = {
      ...v,
      imageUrl: v.imageUrl || null,
      startAt: new Date(v.startAt).toISOString(),
      endAt: new Date(v.endAt).toISOString(),
      cutoffAt: new Date(v.cutoffAt).toISOString(),
    };
    this.saving = true;
    const request$ = this.editing
      ? this.activities.update(this.editing.id, input)
      : this.activities.create(input);
    request$.subscribe({
      next: (a) => {
        this.saving = false;
        this.formOpen = false;
        this.toast.success(
          this.editing
            ? `"${a.title}" updated. Registered employees were notified.`
            : `"${a.title}" added and now open for registration.`,
        );
      },
      error: (e: HttpErrorResponse) => {
        this.saving = false;
        this.serverError = e.error?.message ?? 'Unable to save.';
      },
    });
  }

  /**
   * Deletes the selected activity after confirmation.
   */
  confirmDelete(): void {
    if (!this.deleting) return;
    const a = this.deleting;
    this.saving = true;
    this.activities.remove(a.id).subscribe({
      next: () => {
        this.saving = false;
        this.deleting = null;
        this.toast.success(`"${a.title}" removed.`);
      },
      error: (e: HttpErrorResponse) => {
        this.saving = false;
        this.toast.error(e.error?.message ?? 'Unable to remove.');
      },
    });
  }

  /**
   * Returns the registration ID for efficient list rendering.
   */
  trackById(_: number, a: Activity): string {
    return a.id;
  }
}
