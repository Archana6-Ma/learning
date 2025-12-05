import { Component, OnInit, ElementRef, ViewChild } from '@angular/core';
import { ViewChildren, QueryList } from '@angular/core';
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
  loading = true;
  courseProgressChartData: any = { labels: [], datasets: [] };
  courseProgressChartOptions: any = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: 'top' }
    },
    scales: {
      x: { ticks: { color: '#000' }, grid: { color: 'transparent' } },
      y: { beginAtZero: true, ticks: { color: '#000' }, grid: { color: 'rgba(0,0,0,0.08)' } }
    },
    elements: { bar: { categoryPercentage: 0.6, barPercentage: 0.8 } }
  };

  passStatsChartData: any = { labels: [], datasets: [] };
  passStatsChartOptions: any = { responsive: true, indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: '#000' }, grid: { color: 'transparent' } }, y: { ticks: { color: '#000' }, grid: { color: 'transparent' } } } };

  assessmentDonutData: any = { labels: [], datasets: [] };
  gradePieData: any = { labels: [], datasets: [] };
isDark=true;
  @ViewChild('courseCanvas', { static: false }) courseCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('passCanvas', { static: false }) passCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('donutCanvas', { static: false }) donutCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('pieCanvas', { static: false }) pieCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('rankRow', { static: false }) rankRow!: ElementRef<HTMLDivElement>;

  courseChart: any = null;
  passChart: any = null;
  donutChart: any = null;
  pieChart: any = null;
  mergedDashboard: any = null;
  data2024: any = null;
  data2025: any = null;
  rankings: any[] = [];
  selectedDistrict: string = 'All District';
  searchTerm: string = '';
  searchResults: Array<any> = [];
  period: 'Monthly'|'Quarterly' = 'Monthly';
  selectedYear: '2024'|'2025' = '2024';
  rankBy: 'enrollment'|'pass' = 'enrollment';

  constructor(private http: HttpClient) { }

  ngOnInit(): void {
    this.initTheme();
    const urls = [
      'assets/data/dashboard_2025.json',
      'assets/data/dashboard_2024.json'
    ];

    Promise.all(urls.map(u => this.http.get<any>(u).toPromise().catch(() => null)))
      .then(results => {
        const r2025 = results[0];
        const r2024 = results[1];
        this.data2025 = r2025;
        this.data2024 = r2024;
        const merged = this.mergeDashboard(r2025, r2024);

        if (!merged) {
          this.summary = {
            totalLearners: 0,
            male: 0,
            female: 0,
            others: 0,
            activeLearners: 0,
            engagedLearners: 0
          };
          this.districts = [];
        } else {
            const srcSummary = merged.summary || merged;
            this.summary.totalLearners = srcSummary.totalLearners || srcSummary.total_enrolled || srcSummary.total || 0;
            this.summary.male = srcSummary.male || 0;
            this.summary.female = srcSummary.female || 0;
            this.summary.others = srcSummary.others || 0;
            this.summary.activeLearners = srcSummary.activeLearners || srcSummary.active || 0;
            this.summary.engagedLearners = srcSummary.engagedLearners || srcSummary.engaged || 0;

            this.mergedDashboard = merged;

            this.rankings = (merged.districtRanking && Array.isArray(merged.districtRanking.districts)) ? merged.districtRanking.districts : (Array.isArray(merged.districts) ? merged.districts : []);

            this.districts = Array.isArray(merged.districts) ? merged.districts : (merged.data && Array.isArray(merged.data.districts) ? merged.data.districts : []);

            if(!merged.summary) this.ensureSummaryFromDistricts(merged);

            this.prepareCharts(this.mergedForSelection());
        }
      })
      .finally(() => this.loading = false);
  }

  mergedForSelection(){
    if(!this.mergedDashboard) return {};
    if(this.selectedDistrict === 'All District') return this.mergedDashboard;

    const byName = (arr:any[])=> arr.find((x:any)=> (x.district||x.name||'').toLowerCase() === this.selectedDistrict.toLowerCase());
    let d = null;
    if(this.rankings && this.rankings.length) d = byName(this.rankings as any);
    if(!d && this.districts && this.districts.length) d = byName(this.districts as any);

    if(!d) return this.mergedDashboard;

    const cp = (this.mergedDashboard.courseProgress||[]).filter((c:any)=>(c.district||c.districtName||c.name||'').toLowerCase()===this.selectedDistrict.toLowerCase());
    const f: any = {
      summary: {
        totalLearners: d.enrolled || d.enrollment || 0,
        male: d.male || 0,
        female: d.female || 0,
        others: d.others || 0,
        activeLearners: d.active || d.activeLearners || 0,
        engagedLearners: d.engaged || d.engagedLearners || 0
      },
      courseProgress: cp.length ? cp : [{ district: d.district || d.name, below: 0, average: 0, good: 0 }],
      passStats: {
        overallLearners: d.enrolled || 0,
        assessmentTaken: d.assessmentCompleted || 0,
        passed: d.passed || 0,
        failed: (d.enrolled || 0) - (d.passed || 0)
      },
      assessmentCompletion: { completedPercent: d.completionRatePercent || 0, notCompletedPercent: 100 - (d.completionRatePercent||0) },
      gradeBreakdown: this.mergedDashboard.gradeBreakdown || []
    };
    return f;
  }

onDistrictChange() {
  this.selectedDistrict = this.selectedDistrict;
}

  setPeriod(p: 'Monthly'|'Quarterly'){
    this.period = p;
    console.log('Period set to', p);
  }

  onYearChange(){
    this.loading = true;
    const cached = this.selectedYear === '2025' ? this.data2025 : this.data2024;
    const apply = (data:any)=>{
      this.selectedDistrict = 'All District';
      this.searchTerm = '';

      this.mergedDashboard = this.mergeDashboard(data, {});
      const md = this.mergedDashboard || data || {};
      this.rankings = (md?.districtRanking && Array.isArray(md.districtRanking.districts)) ? md.districtRanking.districts : (Array.isArray(md.districts) ? md.districts : []);
      this.districts = Array.isArray(md.districts) ? md.districts : (md.data && Array.isArray(md.data.districts) ? md.data.districts : []);

      if(!md.summary) this.ensureSummaryFromDistricts(md);
      const srcSummary = md.summary || md;
      this.summary.totalLearners = srcSummary.totalLearners || srcSummary.total_enrolled || srcSummary.total || 0;
      this.summary.male = srcSummary.male || 0;
      this.summary.female = srcSummary.female || 0;
      this.summary.others = srcSummary.others || 0;
      this.summary.activeLearners = srcSummary.activeLearners || srcSummary.active || 0;
      this.summary.engagedLearners = srcSummary.engagedLearners || srcSummary.engaged || 0;

      this.prepareCharts(this.mergedForSelection());
      this.loading = false;
    };

    if(cached){
      apply(cached);
      return;
    }

    const path = `assets/data/dashboard_${this.selectedYear}.json`;
    this.http.get<any>(path).toPromise().then((data:any)=>{
      if(this.selectedYear === '2025') this.data2025 = data; else this.data2024 = data;
      apply(data);
    }).catch(err=>{
      console.warn('Failed to load year data', err);
    });
  }

  onRankByChange(){
    this.sortRankings();
  }

  sortRankings(){
    if(!this.rankings || !this.rankings.length) return;
    if(this.rankBy === 'enrollment'){
      this.rankings.sort((a:any,b:any)=> (b.enrolled||b.enrollment||0) - (a.enrolled||a.enrollment||0));
    } else {
      this.rankings.sort((a:any,b:any)=> (b.completionRatePercent||0) - (a.completionRatePercent||0));
    }
  }

  rankScroll(dir: number){
    try{
      const el = this.rankRow && this.rankRow.nativeElement;
      if(!el) return;
      const w = el.clientWidth;
      el.scrollBy({ left: dir * (w * 0.6), behavior: 'smooth' });
    }catch(e){ }
  }

  ensureSummaryFromDistricts(merged: any){
    if(!merged) return;
    const districts = Array.isArray(merged.districts) ? merged.districts : [];
    if(districts.length===0) return;

    const sum = districts.reduce((acc:any, d:any)=>{
      acc.totalLearners += (d.enrollment || d.totalLearners || d.total || 0);
      acc.male += (d.male || d.males || 0);
      acc.female += (d.female || d.females || 0);
      acc.others += (d.others || 0);
      acc.activeLearners += (d.active || d.activeLearners || 0);
      acc.engagedLearners += (d.engaged || d.engagedLearners || 0);
      return acc;
    }, { totalLearners:0, male:0, female:0, others:0, activeLearners:0, engagedLearners:0 });

    merged.totalLearners = merged.totalLearners || sum.totalLearners;
    merged.male = merged.male || sum.male;
    merged.female = merged.female || sum.female;
    merged.others = merged.others || sum.others;
    merged.activeLearners = merged.activeLearners || sum.activeLearners;
    merged.engagedLearners = merged.engagedLearners || sum.engagedLearners;
  }

  mergeDashboard(a: any, b: any){
    if(!a && !b) return null;
    const primary = a || {};
    const secondary = b || {};

    const merged: any = { ...secondary, ...primary };

    const mergeArrayByKey = (key:string, idKey='district')=>{
      const arrA = (primary[key] && Array.isArray(primary[key])) ? primary[key] : [];
      const arrB = (secondary[key] && Array.isArray(secondary[key])) ? secondary[key] : [];
      const map = new Map<string, any>();
      arrB.forEach((it:any)=> {
        const k = (it[idKey]||it.name||'')+'';
        map.set(k, it);
      });
      arrA.forEach((it:any)=>{
        const k = (it[idKey]||it.name||'')+'';
        map.set(k, { ...(map.get(k) || {}), ...it });
      });
      return Array.from(map.values());
    };

    merged.courseProgress = mergeArrayByKey('courseProgress','district');
    merged.gradeBreakdown = mergeArrayByKey('gradeBreakdown','grade');
    merged.districts = mergeArrayByKey('districts','name');

    merged.passStats = { ...(secondary.passStats||{}), ...(primary.passStats||{}) };
    merged.assessmentCompletion = { ...(secondary.assessmentCompletion||{}), ...(primary.assessmentCompletion||{}) };

    return merged;
  }

  prepareCharts(f: any){
    let cp = f.courseProgress ?? [];
    if((!cp || cp.length === 0) && this.mergedDashboard && Array.isArray(this.mergedDashboard.courseProgress) && this.mergedDashboard.courseProgress.length){
      cp = this.mergedDashboard.courseProgress;
    }
    if(!cp || cp.length === 0){
      cp = [{ district: 'No data', below: 0, average: 0, good: 0 }];
    }

    this.courseProgressChartData.labels = cp.map((c: any) => c.district || c.districtName || c.name);
    this.courseProgressChartData.datasets = [
      { label: 'Below', data: cp.map((c: any) => c.below ?? 0), backgroundColor: '#f56a6a' },
      { label: 'Average', data: cp.map((c: any) => c.average ?? 0), backgroundColor: '#3ee3a9' },
      { label: 'Good', data: cp.map((c: any) => c.good ?? 0), backgroundColor: '#2b8aee' }
    ];

    const ps = f.passStats ?? {};
    this.passStatsChartData.labels = ['Overall Learners','Assessment taken','Passed','Failed'];
    this.passStatsChartData.datasets = [{ data: [ps.overallLearners||0, ps.assessmentTaken||0, ps.passed||0, ps.failed||0], backgroundColor: ['#2b8aee','#3ee3a9','#3db5b0','#f56a6a'] }];

    const ac = f.assessmentCompletion ?? {};
    this.assessmentDonutData.labels = ['Completed','Not Completed'];
    this.assessmentDonutData.datasets = [{ data: [ac.completedPercent||0, ac.notCompletedPercent||0], backgroundColor: ['#2b8aee','#f6a623'] }];

    const gb = f.gradeBreakdown ?? [];
    this.gradePieData.labels = gb.map((g: any) => g.label || g.grade);
    this.gradePieData.datasets = [{ data: gb.map((g: any) => g.percent || 0), backgroundColor: ['#8adeff','#3ee3a9','#f6a623','#f56a6a','#d1d5db'] }];

    setTimeout(()=> this.renderCharts(), 0);
  }

  renderCharts(){
    this.courseChart?.destroy();
    this.passChart?.destroy();
    this.donutChart?.destroy();
    this.pieChart?.destroy();

    if(this.courseCanvas){
      this.courseChart = new Chart(this.courseCanvas.nativeElement.getContext('2d') as any,{
        type: 'bar',
        data: this.courseProgressChartData,
        options: this.courseProgressChartOptions
      });
    }

    if(this.passCanvas){
      this.passChart = new Chart(this.passCanvas.nativeElement.getContext('2d') as any,{
        type: 'bar',
        data: this.passStatsChartData,
        options: this.passStatsChartOptions
      });
    }

    if(this.donutCanvas){
      this.donutChart = new Chart(this.donutCanvas.nativeElement.getContext('2d') as any,{
        type: 'doughnut',
        data: this.assessmentDonutData
      });
    }

    if(this.pieCanvas){
      this.pieChart = new Chart(this.pieCanvas.nativeElement.getContext('2d') as any,{
        type: 'pie',
        data: this.gradePieData
      });
    }

    this.updateChartsTheme();
  }

  theme: 'dark'|'light' = 'dark';

  initTheme(){
    const savedTheme = localStorage.getItem('theme');
  this.isDark = savedTheme === 'dark';
  document.body.classList.toggle('dark-theme', this.isDark);
    this.applyTheme();
  }


loadYear(year: string) {
  const data = year === '2025' ? this.data2025 : this.data2024;
  if (!data) return;

  this.mergedDashboard = this.mergeDashboard(data, {});
  const md = this.mergedDashboard || data || {};

  this.rankings = (md?.districtRanking && Array.isArray(md.districtRanking.districts)) ? md.districtRanking.districts : (Array.isArray(md.districts) ? md.districts : []);
  this.districts = Array.isArray(md.districts) ? md.districts : (md.data && Array.isArray(md.data.districts) ? md.data.districts : []);

  if(!md.summary) this.ensureSummaryFromDistricts(md);
  const srcSummary = md.summary || md;
  this.summary.totalLearners = srcSummary.totalLearners || srcSummary.total_enrolled || srcSummary.total || 0;
  this.summary.male = srcSummary.male || 0;
  this.summary.female = srcSummary.female || 0;
  this.summary.others = srcSummary.others || 0;
  this.summary.activeLearners = srcSummary.activeLearners || srcSummary.active || 0;
  this.summary.engagedLearners = srcSummary.engagedLearners || srcSummary.engaged || 0;

  this.prepareCharts(this.mergedForSelection());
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
    list.forEach((r:any) => candidates.push({ name: (r.district || r.name), year, raw: r }));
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

selectSuggestion(item: any) {
  if (!item) return;
  this.searchTerm = item.name;
  this.selectedYear = item.year;
  this.loadYear(item.year);
  this.selectedDistrict = item.name; 
  this.searchResults = [];
}

toggleTheme() {
  this.isDark = !this.isDark;
  document.body.classList.toggle('dark-theme', this.isDark);
  localStorage.setItem('theme', this.isDark ? 'dark' : 'light');
}
  applyTheme(){
    if(this.theme==='dark'){
      document.documentElement.classList.add('la-dark');
      document.body.classList.add('la-dark');
    } else {
      document.documentElement.classList.remove('la-dark');
      document.body.classList.remove('la-dark');
    }
    this.updateChartsTheme();
  }

  updateChartsTheme(){
    try{
      const root = document.documentElement;
      const style = getComputedStyle(root);
      const textColor = style.getPropertyValue('--text')?.trim() || '#000';
      const mutedColor = style.getPropertyValue('--muted')?.trim() || '#6b7280';
      const cardBg = style.getPropertyValue('--card')?.trim() || '#fff';
      const darkActive = root.classList.contains('la-dark') || document.body.classList.contains('la-dark');
      const gridColor = darkActive ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';

      const applyTo = (ch: any) => {
        if(!ch) return;
        ch.options = ch.options || {};
        ch.options.plugins = ch.options.plugins || {};

        ch.options.plugins.legend = ch.options.plugins.legend || {};
        ch.options.plugins.legend.labels = ch.options.plugins.legend.labels || {};
        ch.options.plugins.legend.labels.color = textColor;

        if(ch.options.plugins.title){
          ch.options.plugins.title.color = textColor;
        }

        if(ch.options.plugins.tooltip){
          ch.options.plugins.tooltip.titleColor = textColor;
          ch.options.plugins.tooltip.bodyColor = textColor;
          ch.options.plugins.tooltip.backgroundColor = cardBg;
          ch.options.plugins.tooltip.borderColor = mutedColor;
          ch.options.plugins.tooltip.borderWidth = 1;
        }

        if(ch.options.scales){
          Object.keys(ch.options.scales).forEach((s:any)=>{
            ch.options.scales[s].ticks = ch.options.scales[s].ticks || {};
            ch.options.scales[s].ticks.color = textColor;
            ch.options.scales[s].grid = ch.options.scales[s].grid || {};
            ch.options.scales[s].grid.color = gridColor;
            ch.options.scales[s].title = ch.options.scales[s].title || {};
            ch.options.scales[s].title.color = textColor;
          });
        }

        try{ ch.update(); }catch(e){ }
      };

      applyTo(this.courseChart);
      applyTo(this.passChart);
      applyTo(this.donutChart);
      applyTo(this.pieChart);
    }catch(e){
    }
  }
}
