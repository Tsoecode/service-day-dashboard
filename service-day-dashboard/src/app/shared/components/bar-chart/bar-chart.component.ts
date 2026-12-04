import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/**
 * Describes bar datum data used by the application.
 */
export interface BarDatum {
  key: string;
  label: string;
  value: number;
  total: number;
}

/**
 * Renders chart totals and proportionate bars for dashboard data.
 */
@Component({
  standalone: false,
  selector: 'app-bar-chart',
  templateUrl: './bar-chart.component.html',
  styleUrl: './bar-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BarChartComponent {
  @Input() data: BarDatum[] = [];
  /**
   * Returns the largest total in the chart, with a minimum scale of one.
   */
  get max(): number {
    return Math.max(1, ...this.data.map((d) => d.total));
  }
  /**
   * Calculates the bar height relative to the largest chart total.
   */
  height(d: BarDatum): number {
    return (d.total / this.max) * 100;
  }
  /**
   * Calculates the filled share of the bar as a percentage.
   */
  fill(d: BarDatum): number {
    return d.total ? (d.value / d.total) * 100 : 0;
  }
}
