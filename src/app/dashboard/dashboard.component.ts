import { Component, OnInit, ElementRef, ViewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import Chart from 'chart.js/auto';

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit {
  summary: any = {};
  districts: any[] = [];
  rankings: any[] = [];
  mergedDashboard: any = null;
  loading = true;

  period: 'Monthly'|'Quarterly' = 'Monthly';
  selectedYear: '2024'|'2025' = '2024';
  selectedDistrict: string = 'All District';
  rankBy: 'enrollment'|'pass' = 'enrollment';

  searchTerm = '';
  searchResults: any[] = [];

  isDark = true;

  @ViewChild('courseCanvas') courseCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('passCanvas') passCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('donutCanvas') donutCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('pieCanvas') pieCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('rankRow') rankRow!: ElementRef<HTMLDivElement>;

  courseChart: any = null;
  passChart: any = null;
  donutChart: any = null;
  pieChart: any = null;

  data2024: any = null;
  data2025: any = null;

  courseProgressChartData: any = { labels: [], datasets: [] };
  courseProgressChartOptions: any = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: 'top' } },
    scales: {
      x: { ticks: { color: '#000' }, grid: { color: 'transparent' } },
      y: { beginAtZero: true, ticks: { color: '#000' }, grid: { color: 'rgba(0,0,0,0.08)' } }
    },
    elements: { bar: { categoryPercentage: 0.6, barPercentage: 0.8 } }
  };

  passStatsChartData: any = { labels: [], datasets: [] };
  passStatsChartOptions: any = {
    responsive: true,
    indexAxis: 'y',
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      x: { ticks: { color: '#000' }, grid: { color: 'transparent' } },
      y: { ticks: { color: '#000' }, grid: { color: 'transparent' } }
    }
  };
theme: 'dark'|'light' = 'dark';
  assessmentDonutData: any = { labels: [], datasets: [] };
  gradePieData: any = { labels: [], datasets: [] };

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.initTheme();
    this.loadDashboardData();
  }

  loadDashboardData() {
    const urls = ['assets/data/dashboard_2025.json', 'assets/data/dashboard_2024.json'];
    Promise.all(urls.map(u => this.http.get<any>(u).toPromise().catch(() => null)))
      .then(([r2025, r2024]) => {
        this.data2025 = r2025;
        this.data2024 = r2024;
        this.mergedDashboard = this.mergeDashboard(r2025, r2024);
        this.rankings = this.mergedDashboard?.districtRanking?.districts || [];
        this.districts = this.mergedDashboard?.districts || [];
        this.setSummary(this.mergedDashboard);
        this.prepareCharts(this.mergedForSelection());
      })
      .finally(() => this.loading = false);
  }

  mergeDashboard(primary: any, secondary: any) {
    if (!primary && !secondary) return null;
    const merged: any = { ...secondary, ...primary };
    const mergeArrayByKey = (key: string, idKey = 'district') => {
      const arrA = primary[key] ?? [];
      const arrB = secondary[key] ?? [];
      const map = new Map<string, any>();
      arrB.forEach((item: any) => map.set(item[idKey] || item.name || '', item));
      arrA.forEach((item: any) => map.set(item[idKey] || item.name || '', { ...(map.get(item[idKey] || item.name || '') || {}), ...item }));
      return Array.from(map.values());
    };
    merged.courseProgress = mergeArrayByKey('courseProgress', 'district');
    merged.gradeBreakdown = mergeArrayByKey('gradeBreakdown', 'grade');
    merged.districts = mergeArrayByKey('districts', 'name');
    merged.passStats = { ...(secondary?.passStats ?? {}), ...(primary?.passStats ?? {}) };
    merged.assessmentCompletion = { ...(secondary?.assessmentCompletion ?? {}), ...(primary?.assessmentCompletion ?? {}) };
    return merged;
  }

  setSummary(data: any) {
    if (!data) return;
    const srcSummary = data.summary ?? {};
    this.summary = {
      totalLearners: srcSummary.totalLearners ?? 0,
      male: srcSummary.male ?? 0,
      female: srcSummary.female ?? 0,
      others: srcSummary.others ?? 0,
      activeLearners: srcSummary.activeLearners ?? 0,
      engagedLearners: srcSummary.engagedLearners ?? 0
    };
  }

  mergedForSelection() {
    if (!this.mergedDashboard) return {};
    if (this.selectedDistrict === 'All District') return this.mergedDashboard;

    const byName = (arr: any[]) => arr.find(x => (x.district || x.name || '').toLowerCase() === this.selectedDistrict.toLowerCase());
    let d = byName(this.rankings) || byName(this.districts);
    if (!d) return this.mergedDashboard;

    const cp = (this.mergedDashboard.courseProgress ?? []).filter((c: any) => (c.district || c.districtName || c.name || '').toLowerCase() === this.selectedDistrict.toLowerCase());
    return {
      summary: {
        totalLearners: d.enrolled ?? d.enrollment ?? 0,
        male: d.male ?? 0,
        female: d.female ?? 0,
        others: d.others ?? 0,
        activeLearners: d.active ?? d.activeLearners ?? 0,
        engagedLearners: d.engaged ?? d.engagedLearners ?? 0
      },
      courseProgress: cp.length ? cp : [{ district: d.district || d.name, below: 0, average: 0, good: 0 }],
      passStats: {
        overallLearners: d.enrolled ?? 0,
        assessmentTaken: d.assessmentCompleted ?? 0,
        passed: d.passed ?? 0,
        failed: (d.enrolled ?? 0) - (d.passed ?? 0)
      },
      assessmentCompletion: {
        completedPercent: d.completionRatePercent ?? 0,
        notCompletedPercent: 100 - (d.completionRatePercent ?? 0)
      },
      gradeBreakdown: this.mergedDashboard.gradeBreakdown ?? []
    };
  }

  prepareCharts(f: any) {
    if (!f) return;

    this.courseProgressChartData.labels = f.courseProgress.map((c: any) => c.district || c.districtName || c.name);
    this.courseProgressChartData.datasets = [
      { label: 'Below', data: f.courseProgress.map((c: any) => c.below ?? 0), backgroundColor: '#f56a6a' },
      { label: 'Average', data: f.courseProgress.map((c: any) => c.average ?? 0), backgroundColor: '#3ee3a9' },
      { label: 'Good', data: f.courseProgress.map((c: any) => c.good ?? 0), backgroundColor: '#2b8aee' }
    ];

    this.passStatsChartData.labels = ['Overall Learners', 'Assessment Taken', 'Passed', 'Failed'];
    this.passStatsChartData.datasets = [{
      data: [f.passStats.overallLearners ?? 0, f.passStats.assessmentTaken ?? 0, f.passStats.passed ?? 0, f.passStats.failed ?? 0],
      backgroundColor: ['#2b8aee','#3ee3a9','#3db5b0','#f56a6a']
    }];

    this.assessmentDonutData.labels = ['Completed', 'Not Completed'];
    this.assessmentDonutData.datasets = [{ data: [f.assessmentCompletion.completedPercent ?? 0, f.assessmentCompletion.notCompletedPercent ?? 0], backgroundColor: ['#2b8aee','#f6a623'] }];

    this.gradePieData.labels = f.gradeBreakdown.map((g: any) => g.label || g.grade);
    this.gradePieData.datasets = [{ data: f.gradeBreakdown.map((g: any) => g.percent ?? 0), backgroundColor: ['#8adeff','#3ee3a9','#f6a623','#f56a6a','#d1d5db'] }];

    setTimeout(() => this.renderCharts(), 0);
  }

  renderCharts() {
    const destroyIfExists = (ch: any) => { if (ch) { ch.destroy(); ch = null; } };

    destroyIfExists(this.courseChart);
    destroyIfExists(this.passChart);
    destroyIfExists(this.donutChart);
    destroyIfExists(this.pieChart);

    if (this.courseCanvas?.nativeElement) this.courseChart = new Chart(this.courseCanvas.nativeElement, { type: 'bar', data: this.courseProgressChartData, options: this.courseProgressChartOptions });
    if (this.passCanvas?.nativeElement) this.passChart = new Chart(this.passCanvas.nativeElement, { type: 'bar', data: this.passStatsChartData, options: this.passStatsChartOptions });
    if (this.donutCanvas?.nativeElement) this.donutChart = new Chart(this.donutCanvas.nativeElement, { type: 'doughnut', data: this.assessmentDonutData });
    if (this.pieCanvas?.nativeElement) this.pieChart = new Chart(this.pieCanvas.nativeElement, { type: 'pie', data: this.gradePieData });
    this.updateChartsTheme();
  }

  onDistrictChange() { this.prepareCharts(this.mergedForSelection()); }

  onYearChange() { this.loadYear(this.selectedYear); }

  loadYear(year: string) {
    const data = year === '2025' ? this.data2025 : this.data2024;
    if (!data) return;

    this.mergedDashboard = this.mergeDashboard(data, {});
    this.rankings = this.mergedDashboard?.districtRanking?.districts || [];
    this.districts = this.mergedDashboard?.districts || [];
    this.selectedDistrict = 'All District';
    this.setSummary(this.mergedDashboard);
    this.prepareCharts(this.mergedForSelection());
  }

  onRankByChange() { this.sortRankings(); }
  sortRankings() {
    if (!this.rankings?.length) return;
    this.rankings.sort((a, b) => this.rankBy === 'enrollment'
      ? (b.enrolled ?? b.enrollment ?? 0) - (a.enrolled ?? a.enrollment ?? 0)
      : (b.completionRatePercent ?? 0) - (a.completionRatePercent ?? 0));
  }

  rankScroll(dir: number) {
    const el = this.rankRow?.nativeElement;
    if (!el) return;
    const w = el.clientWidth;
    el.scrollBy({ left: dir * w * 0.6, behavior: 'smooth' });
  }

  initTheme() {
    const saved = localStorage.getItem('theme');
    this.isDark = saved !== 'light';
    document.body.classList.toggle('dark-theme', this.isDark);
  }

  toggleTheme() {
    this.isDark = !this.isDark;
    document.body.classList.toggle('dark-theme', this.isDark);
    localStorage.setItem('theme', this.isDark ? 'dark' : 'light');
  }

  updateChartsTheme() {
    const color = this.isDark ? '#fff' : '#000';
    [this.courseChart, this.passChart, this.donutChart, this.pieChart].forEach(ch => {
      if (!ch) return;
      if (ch.options?.plugins?.legend?.labels) ch.options.plugins.legend.labels.color = color;
      if (ch.options?.scales) Object.values(ch.options.scales).forEach((s: any) => s.ticks.color = color);
      try { ch.update(); } catch(e) {}
    });
  }
onSearch() {
  const q = (this.searchTerm || '').trim().toLowerCase();
  if (!q) {
    this.searchResults = [];
    this.selectedDistrict = 'All District';
    return;
  }

  const candidates: Array<any> = [];
  const pushFrom = (data: any, year: string) => {
    if (!data) return;
    const list = (data.districtRanking?.districts) || (data.districts || []);
    list.forEach((r: any) => candidates.push({ name: (r.district || r.name), year, raw: r }));
  };

  pushFrom(this.data2025, '2025');
  pushFrom(this.data2024, '2024');

  const matches = candidates.filter(c => c.name.toLowerCase().includes(q));
  this.searchResults = matches.slice(0, 12);

  if (matches.length === 1) {
    const m = matches[0];
    this.selectedYear = m.year;
    this.loadYear(m.year);
    this.selectedDistrict = m.name;
    this.searchResults = [];
  }
}
setPeriod(p: 'Monthly'|'Quarterly'){
   this.period = p; console.log('Period set to', p); 
  }
selectSuggestion(item: any) {
  if (!item) return;
  this.searchTerm = item.name;
  this.selectedYear = item.year;
  this.loadYear(item.year);
  this.selectedDistrict = item.name; 
  this.searchResults = [];
}

}
