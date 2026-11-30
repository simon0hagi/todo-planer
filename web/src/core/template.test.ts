/**
 * Vorlagen (LOGIC.md 12): Rundlauf Projekt → Vorlage → neues Projekt → Vorlage und tolerantes
 * Lesen von `content`. Die gemeinsamen Testfälle laufen in logic-vectors.test.ts.
 */
import { describe, expect, it } from 'vitest';
import type { AppRecord, DataSnapshot, Label, Project, Section, Task } from './model';
import { EMPTY_SNAPSHOT } from './model';
import { instantiateTemplate, templateFromProject, templateStats } from './template';
import { fillRecord } from './testing/fill';

const NOW = '2026-11-23T18:00:00.000Z';

function counter(prefix: string): () => string {
  let i = 0;
  return () => `${prefix}${++i}`;
}

function snapshotWith(records: AppRecord[], base: DataSnapshot = EMPTY_SNAPSHOT): DataSnapshot {
  return {
    ...base,
    projects: [...base.projects, ...records.filter((r): r is Project => r.type === 'project')],
    sections: [...base.sections, ...records.filter((r): r is Section => r.type === 'section')],
    tasks: [...base.tasks, ...records.filter((r): r is Task => r.type === 'task')],
  };
}

const task = (partial: Record<string, unknown>) => fillRecord<Task>('task', partial);

const source: DataSnapshot = {
  ...EMPTY_SNAPSHOT,
  projects: [fillRecord<Project>('project', { id: 'p1', name: 'Umzug', color: 'violet', viewMode: 'board', sortOrder: 2048 })],
  sections: [
    fillRecord<Section>('section', { id: 'sb', projectId: 'p1', name: 'Packen', sortOrder: 5 }),
    fillRecord<Section>('section', { id: 'sa', projectId: 'p1', name: 'Planen', sortOrder: 1 }),
    fillRecord<Section>('section', { id: 'sleer', projectId: 'p1', name: 'Leer', sortOrder: 9 }),
  ],
  labels: [fillRecord<Label>('label', { id: 'l1' }), fillRecord<Label>('label', { id: 'l2' })],
  tasks: [
    task({ id: 'x1', projectId: 'p1', title: 'Ohne Abschnitt', priority: 1, sortOrder: 3, deadlineDate: '2026-12-01' }),
    task({ id: 'x1a', projectId: 'p1', parentId: 'x1', title: 'Unter x1', durationMin: 45, sortOrder: 7 }),
    task({ id: 'a1', projectId: 'p1', sectionId: 'sa', title: 'Termin', description: 'Mit Notiz', labelIds: ['l2', 'l1'], sortOrder: 10 }),
    task({ id: 'a1b', projectId: 'p1', sectionId: 'sa', parentId: 'a1', title: 'Zweite', sortOrder: 20 }),
    task({ id: 'a1a', projectId: 'p1', sectionId: 'sa', parentId: 'a1', title: 'Erste', sortOrder: 10 }),
    task({ id: 'a2', projectId: 'p1', sectionId: 'sa', title: 'Danach', sortOrder: 11, recurrence: null }),
    task({ id: 'b1', projectId: 'p1', sectionId: 'sb', title: 'Bücher', priority: 3, sortOrder: -4 }),
    task({ id: 'done', projectId: 'p1', sectionId: 'sb', title: 'Fertig', completedAt: NOW, sortOrder: 0 }),
  ],
};

describe('Vorlagen-Rundlauf', () => {
  it('Projekt → Vorlage → neues Projekt → Vorlage ergibt denselben Inhalt', () => {
    const content = templateFromProject(source, 'p1');
    expect(content).not.toBeNull();
    const created = instantiateTemplate(content, 'Umzug 2027', 4096, source.labels, NOW, counter('n'));
    const project = created.find((r): r is Project => r.type === 'project');
    expect(project).toMatchObject({ name: 'Umzug 2027', color: 'violet', viewMode: 'board', sortOrder: 4096 });
    // 1 Projekt + 3 Abschnitte + 7 offene Aufgaben
    expect(created).toHaveLength(11);
    const again = templateFromProject(snapshotWith(created, { ...EMPTY_SNAPSHOT, labels: source.labels }), project!.id);
    expect(again).toStrictEqual(content);
    expect(again?.project).toStrictEqual({ color: 'violet', viewMode: 'board' });
  });

  it('übernimmt keine Deadlines, Wiederholungen und nichts Erledigtes', () => {
    const created = instantiateTemplate(templateFromProject(source, 'p1'), 'X', 0, source.labels, NOW, counter('n'));
    const tasks = created.filter((r): r is Task => r.type === 'task');
    expect(tasks.map((t) => t.title)).not.toContain('Fertig');
    for (const t of tasks) {
      expect(t.deadlineDate).toBeNull();
      expect(t.recurrence).toBeNull();
      expect(t.completedAt).toBeNull();
    }
  });

  it('templateStats zählt Abschnitte und Aufgaben', () => {
    expect(templateStats(templateFromProject(source, 'p1'))).toEqual({ sections: 3, tasks: 7 });
    expect(templateStats({ version: 2 })).toBeNull();
    expect(templateStats(null)).toBeNull();
  });
});

describe('instantiateTemplate liest content tolerant', () => {
  const run = (content: unknown) => instantiateTemplate(content, 'Neu', 1024, [], NOW, counter('n'));

  it('kein Objekt oder ohne Version → nichts', () => {
    expect(run(null)).toEqual([]);
    expect(run([])).toEqual([]);
    expect(run({})).toEqual([]);
    expect(run({ version: '1' })).toEqual([]);
  });

  it('fehlende Listen und Projektangaben → leeres Projekt mit Vorgaben', () => {
    const created = run({ version: 1 });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ type: 'project', color: 'gray', viewMode: 'list', archived: false });
  });

  it('überspringt unpassende Einträge und ersetzt unpassende Werte', () => {
    const created = run({
      version: 1,
      future: { x: 1 },
      project: { color: 42, viewMode: 'kanban' },
      sections: [null, 'x', { key: 's1' }, { key: 's1', name: 'A' }, { key: 's1', name: 'doppelt' }, { name: 'ohne Schlüssel' }],
      tasks: [
        { key: 't0', title: '' },
        { key: 't1', title: 'Gut', sectionKey: 's1', priority: 9, durationMin: 2, description: 7, labelIds: 'l1', extra: true },
        { key: 't1', title: 'Doppelt' },
        { key: 't2', title: 'Kind von unlesbarem', parentKey: 't0' },
        { key: 't3', title: 'Vorwärts', parentKey: 't4' },
        { key: 't4', title: 'Später' },
        { key: 't5', title: 'Selbst', parentKey: 't5' },
      ],
    });
    const sections = created.filter((r): r is Section => r.type === 'section');
    expect(sections.map((s) => s.name)).toEqual(['A']);
    const tasks = created.filter((r): r is Task => r.type === 'task');
    expect(tasks.map((t) => t.title)).toEqual(['Gut', 'Kind von unlesbarem', 'Vorwärts', 'Später', 'Selbst']);
    expect(tasks[0]).toMatchObject({ priority: 4, durationMin: null, description: '', labelIds: [], sectionId: sections[0]!.id });
    expect(tasks.every((t) => t.parentId === null)).toBe(true);
    expect(created[0]).toMatchObject({ color: 'gray', viewMode: 'list' });
    // Ohne Abschnitt: 1024, 2048, … in Listenreihenfolge
    expect(tasks.slice(1).map((t) => t.sortOrder)).toEqual([1024, 2048, 3072, 4096]);
  });
});
