/** Demo-Daten zum Ausprobieren (Einstellungen → Entwicklung). */
import { addDays, localToInstant } from '../../core/time';
import type { AppRecord, Instant, Label, LocalDate, Project, Section, Task } from '../../core';
import { newId } from '../../features/shared/ids';
import { currentLanguage, texts, type Language } from '../i18n';

/** Builds the samples in the UI language at the time of adding (AP31). */
export function buildDemoData(now: Instant, today: LocalDate, zone: string, lang: Language = currentLanguage()): AppRecord[] {
  const d = texts(lang).demo;
  const base = { createdAt: now, updatedAt: now, deleted: false } as const;
  const project = (name: string, color: string, sortOrder: number): Project => ({
    ...base,
    type: 'project',
    id: newId(),
    name,
    color,
    sortOrder,
    archived: false,
    viewMode: 'list',
  });
  const section = (projectId: string, name: string, sortOrder: number): Section => ({
    ...base,
    type: 'section',
    id: newId(),
    projectId,
    name,
    sortOrder,
  });
  const label = (name: string, color: string): Label => ({ ...base, type: 'label', id: newId(), name, color });
  let order = 0;
  const task = (title: string, patch: Partial<Task> = {}): Task => {
    order += 1024;
    return {
      ...base,
      type: 'task',
      id: newId(),
      title,
      description: '',
      priority: 4,
      projectId: null,
      sectionId: null,
      parentId: null,
      labelIds: [],
      deadlineDate: null,
      deadlineTime: null,
      startDate: null,
      durationMin: null,
      recurrence: null,
      completedAt: null,
      sortOrder: order,
      ...patch,
    };
  };

  const home = project(d.home, 'green', 1024);
  const work = project(d.work, 'blue', 2048);
  const kitchen = section(home.id, d.kitchen, 1024);
  const garden = section(home.id, d.garden, 2048);
  const shopping = label(d.shopping, 'orange');
  const phone = label(d.phone, 'violet');

  const report = task(d.report, {
    projectId: work.id,
    priority: 1,
    deadlineDate: addDays(today, 2),
    deadlineTime: '17:00',
    durationMin: 120,
    description: d.reportDescription,
  });
  const records: AppRecord[] = [
    home,
    work,
    kitchen,
    garden,
    shopping,
    phone,
    task(d.payBill, { priority: 2, deadlineDate: addDays(today, -1) }),
    task(d.callDentist, { labelIds: [phone.id], deadlineDate: today, deadlineTime: '10:30' }),
    task(d.milkBread, { labelIds: [shopping.id], deadlineDate: today }),
    task(d.weekendIdea),
    task(d.waterPlants, {
      projectId: home.id,
      sectionId: garden.id,
      deadlineDate: today,
      recurrence: { freq: 'weekly', interval: 1, weekdays: [], monthDay: null, basis: 'deadline' },
    }),
    task(d.defrostFridge, { projectId: home.id, sectionId: kitchen.id, priority: 3, deadlineDate: addDays(today, 5) }),
    report,
    task(d.checkSheet, { projectId: work.id, parentId: report.id }),
    task(d.writeText, { projectId: work.id, parentId: report.id }),
    task(d.prepareMeeting, { projectId: work.id, priority: 3, deadlineDate: addDays(today, 1), durationMin: 45 }),
  ];
  const meeting = records[records.length - 1] as Task;
  records.push({
    ...base,
    type: 'timeBlock',
    id: newId(),
    taskId: meeting.id,
    startAt: localToInstant(today, '15:00', zone),
    endAt: localToInstant(today, '15:45', zone),
    doneAt: null,
  });
  records.push({ ...base, type: 'reminder', id: newId(), taskId: report.id, kind: 'beforeDeadline', at: null, offsetMin: 60 });
  return records;
}
