import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { DayPipe, MoneyPipe, thisMonth } from '../core/format';
import { Account, BudgetItem, Category, ImportPreview, ImportResult, ImportRow, ImportTarget, Mapping, TemplateRow } from '../core/models';
import { Session } from '../core/session';
import { MoneyInput, Toasts } from '../ui/ui';
import { categoryOptions } from './txn-form';

/** El servidor genera los archivos; aquí solo se listan. El orden es el recomendado para cargarlas. */
export const TEMPLATES = [
  { slug: 'categorias', name: 'Categorías', help: 'Las que tienes hoy, con sus subcategorías' },
  { slug: 'cuentas', name: 'Cuentas', help: 'Bancos, billeteras y efectivo' }, { slug: 'tarjetas', name: 'Tarjetas', help: 'Cupo, deuda y último extracto' }, { slug: 'creditos', name: 'Créditos', help: 'Deuda, cuota y tasa' },
  { slug: 'patrimonio', name: 'Patrimonio', help: 'Bienes e inversiones' }, { slug: 'recurrentes', name: 'Recurrentes', help: 'Ingresos, gastos y pagos que se repiten' }, { slug: 'presupuesto', name: 'Presupuesto', help: 'Una fila por cada categoría y subcategoría de gasto' }, { slug: 'movimientos', name: 'Movimientos', help: 'Lo que ya entró, salió o se pagó' },
];
interface Line extends BudgetItem { categoryId: string | null; day: number | null; cutDay: number | null }
const TARGETS: { value: ImportTarget; label: string }[] = [{ value: 'INCOME', label: 'Ingreso recurrente' }, { value: 'EXPENSE', label: 'Gasto recurrente' }, { value: 'OBLIGATION', label: 'Pago de deuda' }, { value: 'CARD', label: 'Tarjeta de crédito' }];

@Component({
  selector: 'app-import',
  imports: [FormsModule, ReactiveFormsModule, RouterLink, MoneyPipe, DayPipe, MoneyInput],
  template: `<div class="page"><div class="head"><div><h1>Importar</h1><p>Lee un Excel o CSV. Nada se guarda hasta que revises y confirmes, y tu archivo no se modifica ni se conserva.</p></div></div>
    @if (result(); as r) { <section class="panel"><h2>Importación terminada</h2><ul>@if (r.categories) { <li>{{ r.categories }} categorías nuevas</li> }@if (r.accounts) { <li>{{ r.accounts }} cuentas</li> }@if (r.loans) { <li>{{ r.loans }} créditos</li> }@if (r.assets) { <li>{{ r.assets }} bienes o inversiones</li> }@if (r.cards) { <li>{{ r.cards }} tarjetas</li> }@if (r.recurring) { <li>{{ r.recurring }} recurrentes</li> }@if (r.budgets) { <li>{{ r.budgets }} categorías presupuestadas</li> }@if (r.transactions) { <li>{{ r.transactions }} movimientos</li> }@if (r.skipped) { <li>{{ r.skipped }} filas omitidas</li> }</ul>
      @for (n of r.notes; track n) { <p class="note warn">{{ n }}</p> }<div class="actions">@if (r.recurring) { <a class="btn primary" routerLink="/recurrentes">Revisar recurrentes</a> } @else { <a class="btn primary" routerLink="/">Ver resumen</a> }<button type="button" class="btn" (click)="result.set(null)">Importar otro archivo</button></div></section> }
    @else if (preview(); as p) {
      @for (n of p.notices; track n) { <p class="note">{{ n }}</p> }
      @if (p.layout === 'TEMPLATE') {
        <section class="panel flush"><header><h2>{{ chosen().length }} de {{ items().length }} filas para importar</h2></header>
          @if (failed()) { <p class="note warn pad">{{ failed() === 1 ? 'Una fila tiene' : failed() + ' filas tienen' }} errores. Corrígelas en tu archivo y vuelve a subirlo, o importa solo las demás.</p> }
          <div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Incluir</th><th>Hoja</th><th>Registro</th><th>Resultado</th></tr></thead><tbody>
          @for (r of items(); track r.key) { <tr [class.off]="!!r.error"><td><input type="checkbox" [checked]="r.include" [disabled]="!!r.error" (change)="toggle(r.key)" [attr.aria-label]="'Incluir ' + r.name"></td><td>{{ r.sheet }}<span class="sub">Fila {{ r.row }}</span></td>
            <td class="wide"><b>{{ r.name }}</b><span class="sub">{{ r.detail }}</span></td><td>@if (r.error) { <span [class.bad]="!r.exists">{{ r.error }}</span> } @else { <span class="good">Lista</span> }@for (w of r.warnings; track w) { <span class="sub warn">{{ w }}</span> }</td></tr> }</tbody></table></div></section>
        <div class="actions"><button type="button" class="btn primary" [disabled]="busy() || !chosen().length" (click)="confirmTemplate(p)">Importar {{ chosen().length }} {{ chosen().length === 1 ? 'fila' : 'filas' }}</button><button type="button" class="btn" (click)="discard(p)">Descartar</button></div>
      } @else if (p.layout === 'BUDGET') {
        @if (p.budget!.checks.length) { <div class="note warn"><b>Revisa antes de importar</b><ul>@for (c of p.budget!.checks; track c) { <li>{{ c }}</li> }</ul></div> }
        <form [formGroup]="options" class="filters"><label class="field">Primer mes<input type="month" formControlName="month"></label><label class="field">Cuenta para pagos e ingresos<select formControlName="accountId"><option [ngValue]="null">Definir después</option>@for (a of money(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label><label class="check"><input type="checkbox" formControlName="createBudget"><span>Crear también el presupuesto del mes</span></label></form>
        <section class="panel flush"><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Incluir</th><th>Concepto</th><th>Se guarda como</th><th>Valor</th><th>Detalle</th><th>Día</th></tr></thead><tbody>
          @for (l of lines(); track l.key) { <tr [class.off]="!l.include"><td><input type="checkbox" [(ngModel)]="l.include" [attr.aria-label]="'Incluir ' + l.name"></td>
            <td><input [(ngModel)]="l.name" maxlength="120" [attr.aria-label]="'Nombre de la fila ' + l.row"><span class="sub">{{ l.sheet }}, fila {{ l.row }}</span>@for (w of l.warnings; track w) { <span class="sub warn">{{ w }}</span> }<label class="sub"><input type="checkbox" [(ngModel)]="l.needsReview"> Por confirmar</label></td>
            <td><select [(ngModel)]="l.target" [attr.aria-label]="'Tipo de ' + l.name">@for (t of targets; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select></td>
            <td>@if (l.target === 'CARD') { <span class="sub">Usado</span><input appMoney [(ngModel)]="l.used" [attr.aria-label]="'Usado de ' + l.name"><span class="sub">Cupo</span><input appMoney [(ngModel)]="l.total" [attr.aria-label]="'Cupo de ' + l.name"> } @else { <input appMoney [(ngModel)]="l.amount" [attr.aria-label]="'Valor de ' + l.name"> }</td>
            <td>@switch (l.target) { @case ('OBLIGATION') { <select [(ngModel)]="l.linkKey" [attr.aria-label]="'Tarjeta que paga ' + l.name"><option [ngValue]="null">Vincular después</option>@for (c of cards(); track c.key) { <option [ngValue]="c.key">{{ c.name }}</option> }</select> } @case ('CARD') { <span class="small muted">Completa la tasa después</span> }
              @default { <select [(ngModel)]="l.categoryId" [attr.aria-label]="'Categoría de ' + l.name"><option [ngValue]="null">Sin categoría</option>@for (c of cats(l.target); track c.id) { <option [ngValue]="c.id">{{ c.label }}</option> }</select> } }</td>
            <td><input class="day" type="number" min="1" max="31" [(ngModel)]="l.day" [attr.aria-label]="(l.target === 'CARD' ? 'Día de pago de ' : 'Día de ') + l.name">@if (l.target === 'CARD') { <span class="sub">Corte</span><input class="day" type="number" min="1" max="31" [(ngModel)]="l.cutDay" [attr.aria-label]="'Día de corte de ' + l.name"> }</td></tr> }</tbody></table></div></section>
        <p class="small muted">Si no indicas el día, usamos el primero del mes y lo marcamos por confirmar.</p>
        <div class="actions"><button type="button" class="btn primary" [disabled]="busy()" (click)="confirmBudget(p)">Importar lo seleccionado</button><button type="button" class="btn" (click)="discard(p)">Descartar</button></div>
      } @else {
        <section class="panel"><h2>Columnas</h2>
          @if (p.sample; as s) { <div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><tbody>@for (r of s; track $index) { <tr>@for (c of r; track $index) { <td>{{ c }}</td> }</tr> }</tbody></table></div> }
          <form [formGroup]="map" (ngSubmit)="applyMap(p)" class="grid">
            @if ((p.sheetNames?.length ?? 0) > 1) { <label class="field">Hoja<select formControlName="sheet">@for (n of p.sheetNames; track $index) { <option [ngValue]="$index">{{ n }}</option> }</select></label> }
            @for (c of columnFields; track c.key) { <label class="field">{{ c.label }}<select [formControlName]="c.key"><option [ngValue]="null">No está</option>@for (n of p.columns ?? []; track $index) { <option [ngValue]="$index">{{ n || 'Columna ' + ($index + 1) }}</option> }</select></label> }
            <label class="field">Cuenta de estos movimientos<select formControlName="accountId"><option [ngValue]="null">Elige una cuenta</option>@for (a of ledger(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label><label class="check"><input type="checkbox" formControlName="invert"><span>Los gastos vienen en positivo</span></label>
            <div class="actions wide"><button class="btn">Ver movimientos</button><button type="button" class="btn" (click)="discard(p)">Descartar</button></div></form></section>
        @if (rows().length) { <section class="panel flush"><header><h2>{{ rows().length }} filas</h2></header><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Incluir</th><th>Fecha</th><th>Descripción</th><th class="right">Valor</th><th>Categoría</th></tr></thead><tbody>@for (r of rows(); track r.row) { <tr [class.off]="!r.include"><td><input type="checkbox" [(ngModel)]="r.include" [disabled]="!!r.error" [attr.aria-label]="'Incluir fila ' + r.row"></td><td class="num">{{ r.date | day }}</td><td>{{ r.description }}@if (r.error) { <span class="sub bad">{{ r.error }}</span> }@if (r.duplicate) { <span class="sub warn">Parece repetido</span> }@for (w of r.warnings; track w) { <span class="sub warn">{{ w }}</span> }</td><td class="right num" [class.good]="r.kind === 'INCOME'">{{ r.kind === 'INCOME' ? '+' : '' }}{{ r.amount | money }}</td>
            <td><select [(ngModel)]="r.categoryId" [attr.aria-label]="'Categoría de la fila ' + r.row"><option [ngValue]="null">Elige una categoría</option>@for (c of cats(r.kind); track c.id) { <option [ngValue]="c.id">{{ c.label }}</option> }</select></td></tr> }</tbody></table></div></section>
          <div class="actions"><button type="button" class="btn primary" [disabled]="busy()" (click)="confirmTable(p)">Importar movimientos</button></div> }
      } }
    @else { <section class="panel"><h2>Elige el archivo</h2><p class="muted">Sube una plantilla de FLUIA, un extracto con fecha, descripción y valor, o un presupuesto con ingresos y gastos. Excel (.xlsx) o CSV, hasta 5 MB.</p>
      @if (session.canEdit()) { <label class="field">Archivo<input type="file" accept=".xlsx,.csv" [disabled]="busy()" (change)="upload($any($event.target))"></label> } @else { <p class="note">Tu rol es de solo consulta.</p> }
      @if (busy()) { <p role="status" class="muted">Leyendo el archivo…</p> }</section>
      <section class="panel"><h2>Plantillas</h2><p class="muted">Descarga la que necesites, llénala y súbela aquí. Traen tus categorías, subcategorías, cuentas, entidades y tipos de crédito de hoy.</p>
        <ul class="rows"><li><div><b>Todas en un archivo</b><p class="small muted">Una hoja para cada sección</p></div><div class="actions"><a class="btn small primary" [href]="template('completa')" download aria-label="Descargar todas las plantillas">Descargar</a><a class="btn small" [href]="template('completa', true)" download aria-label="Todas las plantillas con ejemplos">Con ejemplos</a></div></li>
          @for (t of templates; track t.slug) { <li><div><b>{{ t.name }}</b><p class="small muted">{{ t.help }}</p></div><div class="actions"><a class="btn small" [href]="template(t.slug)" download [attr.aria-label]="'Descargar plantilla de ' + t.name">Descargar</a><a class="btn small" [href]="template(t.slug, true)" download [attr.aria-label]="'Plantilla de ' + t.name + ' con ejemplos'">Con ejemplos</a></div></li> }</ul></section> }</div>`,
  styles: `.off{opacity:.55} td input:not([type=checkbox]),td select{min-width:130px} td .day{min-width:70px;width:70px} .sub{display:block} td.wide{min-width:260px;white-space:normal} .pad{margin:0 1.25rem 1rem}`,
})
export class ImportPage {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly targets = TARGETS;
  readonly templates = TEMPLATES;
  readonly items = signal<TemplateRow[]>([]);
  readonly chosen = computed(() => this.items().filter(r => r.include));
  readonly failed = computed(() => this.items().filter(r => r.error && !r.exists).length);
  readonly columnFields: { key: 'date' | 'description' | 'amount' | 'debit' | 'credit'; label: string }[] = [{ key: 'date', label: 'Fecha' }, { key: 'description', label: 'Descripción' }, { key: 'amount', label: 'Valor con signo' }, { key: 'debit', label: 'Débito o salida' }, { key: 'credit', label: 'Crédito o entrada' }];
  readonly preview = signal<ImportPreview | null>(null);
  readonly lines = signal<Line[]>([]);
  readonly rows = signal<ImportRow[]>([]);
  readonly result = signal<ImportResult | null>(null);
  readonly busy = signal(false);
  private readonly accounts = new Loader(() => this.api.get<Account[]>('/accounts'));
  private readonly categories = new Loader(() => this.api.get<Category[]>('/categories'));
  readonly ledger = computed(() => (this.accounts.data() ?? []).filter(a => !a.archived && a.type !== 'LOAN'));
  readonly money = computed(() => this.ledger().filter(a => a.type !== 'CREDIT_CARD'));
  readonly expenseCats = computed(() => categoryOptions(this.categories.data() ?? [], 'EXPENSE'));
  readonly incomeCats = computed(() => categoryOptions(this.categories.data() ?? [], 'INCOME'));
  readonly options = new FormGroup({ month: new FormControl(thisMonth(), { nonNullable: true }), accountId: new FormControl<string | null>(null), createBudget: new FormControl(true, { nonNullable: true }) });
  readonly map = new FormGroup({ sheet: new FormControl(0, { nonNullable: true }), headerRow: new FormControl(0, { nonNullable: true }), date: new FormControl<number | null>(null), description: new FormControl<number | null>(null), amount: new FormControl<number | null>(null), debit: new FormControl<number | null>(null), credit: new FormControl<number | null>(null), invert: new FormControl(false, { nonNullable: true }), accountId: new FormControl<string | null>(null) });

  template(slug: string, samples = false) { return this.api.url(`/templates/${slug}${samples ? '?samples=true' : ''}`); }
  toggle(key: string) { this.items.update(l => l.map(r => r.key === key ? { ...r, include: !r.include } : r)); }
  confirmTemplate(p: ImportPreview) { return this.finish(`/imports/${p.id}/confirm-template`, { rows: this.chosen().map(r => r.key) }); }
  cats(kind: string | null) { return kind === 'INCOME' ? this.incomeCats() : this.expenseCats(); }
  cards() { return this.lines().filter(l => l.target === 'CARD' && l.include); }
  async upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    this.busy.set(true);
    await this.toasts.run(async () => { await this.categories.reload(); this.show(await this.api.upload<ImportPreview>('/imports', file)); });
    this.busy.set(false);
    input.value = '';
  }
  private show(p: ImportPreview) {
    this.preview.set(p);
    this.lines.set((p.budget?.items ?? []).map(i => ({ ...i, categoryId: this.categories.data()?.find(c => c.systemCode === i.categoryCode && i.categoryCode)?.id ?? null, day: null, cutDay: null })));
    this.rows.set(p.rows ?? []);
    this.items.set(p.items ?? []);
    if (p.mapping) this.map.reset(p.mapping);
  }
  async applyMap(p: ImportPreview) {
    const v = this.map.getRawValue();
    if (v.date === null || v.description === null || (v.amount === null && v.debit === null && v.credit === null) || !v.accountId) { this.toasts.show('Indica la fecha, la descripción, el valor y la cuenta', true); return; }
    this.busy.set(true);
    await this.toasts.run(async () => this.show(await this.api.post<ImportPreview>(`/imports/${p.id}/preview`, v)));
    this.busy.set(false);
  }
  async confirmBudget(p: ImportPreview) {
    const items = this.lines().map(l => ({ key: l.key, include: l.include, target: l.target, name: l.name, amount: l.amount, used: l.used, total: l.total, categoryId: l.target === 'INCOME' || l.target === 'EXPENSE' ? l.categoryId : null, linkKey: l.target === 'OBLIGATION' ? l.linkKey : null, day: l.day, cutDay: l.cutDay, needsReview: l.needsReview }));
    await this.finish(`/imports/${p.id}/confirm-budget`, { ...this.options.getRawValue(), items });
  }
  async confirmTable(p: ImportPreview) {
    // Los repetidos dependen de la cuenta: si cambió, primero se vuelven a revisar las filas.
    if (this.map.value.accountId !== (p.mapping?.accountId ?? null)) { await this.applyMap(p); this.toasts.show('Revisamos las filas con esa cuenta. Confírmalas y pulsa Importar otra vez.'); return; }
    if (this.rows().some(r => r.include && !r.categoryId)) { this.toasts.show('Elige la categoría de cada fila incluida', true); return; }
    await this.finish(`/imports/${p.id}/confirm-table`, { mapping: p.mapping as Mapping, rows: this.rows().map(r => ({ row: r.row, include: r.include, categoryId: r.categoryId })) });
  }
  private async finish(path: string, body: unknown) {
    this.busy.set(true);
    await this.toasts.run(async () => { this.result.set(await this.api.post<ImportResult>(path, body)); this.preview.set(null); });
    this.busy.set(false);
  }
  async discard(p: ImportPreview) { if (await this.toasts.run(() => this.api.delete(`/imports/${p.id}`))) this.preview.set(null); }
}
