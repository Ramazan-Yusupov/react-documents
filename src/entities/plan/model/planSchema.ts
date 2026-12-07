import { z } from 'zod';

export const planGroupSchema = z.object({
  id: z.string(),
  title: z.string().trim().min(1),
  checklist: z.boolean().optional(),
});

export const materialFileSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1),
  type: z.string(),
  size: z.number().int().nonnegative(),
  createdAt: z.string(),
  checksum: z.string().optional(),
});

export const planTaskSchema = z.object({
  id: z.string(),
  originId: z.string().optional(),
  title: z.string().trim().min(1),
  durationMin: z.number().min(0),
  xp: z.number().min(0),
  required: z.boolean(),
  groupId: z.string().nullable(),
  scheduledTime: z.string().optional(),
  target: z.number().int().positive().optional(),
  files: z.array(materialFileSchema).max(50).default([]),
  createdAt: z.string().optional(),
});

/** Типы доступных пользовательских виджетов. */
export const planWidgetTypeSchema = z.enum(['day-notes', 'day-goal']);

/** Экземпляр виджета в пользовательском плане. */
export const planWidgetSchema = z.object({
  id: z.string(),
  /**
   * Общий идентификатор серии.
   * У каждого дня собственный id, но экземпляры, созданные
   * командой «Во всех днях», имеют одинаковый seriesId.
   */
  seriesId: z.string().optional(),
  type: planWidgetTypeSchema,
  enabled: z.boolean().default(true),
  notes: z.string().default(''),
  goal: z.object({ title: z.string().trim().min(1), done: z.boolean() }).optional(),
});

/** Элементы верхнего уровня в порядке отображения дня. */
export const planContentOrderItemSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('group'),
    id: z.string(),
  }),
  z.object({
    type: z.literal('task'),
    id: z.string(),
  }),
  z.object({
    type: z.literal('widget'),
    id: z.string(),
  }),
]);

export const planDaySchema = z.object({
  day: z.number().int().positive(),
  groups: z.array(planGroupSchema),
  tasks: z.array(planTaskSchema),
  widgets: z.array(planWidgetSchema).default([]),
  contentOrder: z.array(planContentOrderItemSchema).optional(),
});

export const planTemplateSchema = z.object({
  id: z.string(),
  title: z.string().trim().min(1),
  description: z.string(),
  days: z.array(planDaySchema).min(1),
});

export const userPlanSchema = z.object({
  schemaVersion: z.number(),
  calendarStartDate: z.string().optional(),
  template: planTemplateSchema,
  dayOverrides: z.record(z.string(), planDaySchema),
});

export type PlanGroup = z.infer<typeof planGroupSchema>;
export type PlanTask = z.infer<typeof planTaskSchema>;
export type MaterialFile = z.infer<typeof materialFileSchema>;
export type PlanWidget = z.infer<typeof planWidgetSchema>;
export type PlanWidgetType = z.infer<typeof planWidgetTypeSchema>;
export type PlanContentOrderItem = z.infer<typeof planContentOrderItemSchema>;
export type PlanDay = z.infer<typeof planDaySchema>;
export type PlanTemplate = z.infer<typeof planTemplateSchema>;
export type UserPlanData = z.infer<typeof userPlanSchema>;
