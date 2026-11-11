"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, ChevronLeft, ChevronRight, CircleCheck, Flag, Pause, Play, Plus, Repeat, Inbox as InboxIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, cx, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { addDays, formatDate, formatTime, isoDate } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Assignee, TaskItem, TaskStatus, TaskTemplate } from "@/lib/types";

type Tab = "mine" | "all" | "recurring";
const NEXT: Partial<Record<TaskStatus, "received" | "started" | "done">> = { assigned: "received", received: "started", started: "done" };

/** M-14: the day's tasks (received → started → done) and, for managers, the recurring ones. */
export function TasksView() {
  const t = useTranslations("tasks");
  const { can } = useSession();
  const manager = can("tasks.manage");
  const [tab, setTab] = useState<Tab>("mine");
  const [creating, setCreating] = useState<"task" | "recurring" | null>(null);

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          manager && (
            <>
              <Button variant="secondary" onClick={() => setCreating("recurring")}>
                <Repeat className="size-4" />
                {t("newRecurring")}
              </Button>
              <Button onClick={() => setCreating("task")}>
                <Plus className="size-4" />
                {t("new")}
              </Button>
            </>
          )
        }
      />
      {manager && (
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "mine", label: t("mine") },
            { id: "all", label: t("all") },
            { id: "recurring", label: t("recurring") },
          ]}
        />
      )}
      {tab === "mine" && <TaskBoard mine />}
      {tab === "all" && <TaskBoard />}
      {tab === "recurring" && <Recurring />}

      <Dialog open={!!creating} onClose={() => setCreating(null)} title={creating === "recurring" ? t("newRecurring") : t("new")}>
        {creating && <TaskForm recurring={creating === "recurring"} onDone={() => setCreating(null)} />}
      </Dialog>
    </>
  );
}

function TaskBoard({ mine = false }: { mine?: boolean }) {
  const t = useTranslations("tasks");
  const { branch } = useSession();
  const [date, setDate] = useState(isoDate());
  const [assignee, setAssignee] = useState("");
  const assignees = useAssignees(!mine);
  const params = new URLSearchParams({ date, ...(mine ? { mine: "1" } : {}), ...(assignee ? { assignee_id: assignee } : {}) });
  const { data, isLoading } = useQuery({
    queryKey: ["tasks", branch?.id, params.toString()],
    queryFn: () => apiFetch<TaskItem[]>(`/tasks?${params}`),
    refetchInterval: 60_000,
  });
  const done = data?.filter((x) => x.status === "done").length ?? 0;
  const total = data?.filter((x) => x.status !== "cancelled").length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setDate(addDays(date, -1))} aria-label={t("prevDay")}>
          <ChevronRight className="size-4 ltr:rotate-180" />
        </Button>
        <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-44" dir="ltr" aria-label={t("dueOn")} />
        <Button variant="secondary" size="sm" onClick={() => setDate(addDays(date, 1))} aria-label={t("nextDay")}>
          <ChevronLeft className="size-4 ltr:rotate-180" />
        </Button>
        {!mine && (
          <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-auto" aria-label={t("assignee")}>
            <option value="">{t("everyone")}</option>
            {assignees.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        )}
        {total > 0 && (
          <div className="ms-auto flex items-center gap-3 text-sm text-muted">
            <span>{t("progress", { done, total })}</span>
            <div className="h-2 w-32 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-valuenow={done} aria-valuemax={total}>
              <div className="h-full rounded-full bg-success transition-[width]" style={{ width: `${(done / total) * 100}%` }} />
            </div>
          </div>
        )}
      </div>

      <Card>
        {isLoading || !data ? (
          <Spinner />
        ) : data.length === 0 ? (
          <EmptyState icon={<CircleCheck className="size-8 text-success" />}>{mine ? t("noneMine") : t("none")}</EmptyState>
        ) : (
          <ul className="divide-y divide-border">
            {data.map((task) => (
              <TaskRow key={task.id} task={task} showAssignee={!mine} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function TaskRow({ task, showAssignee }: { task: TaskItem; showAssignee: boolean }) {
  const t = useTranslations();
  const { user, can, locale } = useSession();
  const queryClient = useQueryClient();
  const next = NEXT[task.status];
  const mineToMove = task.assignee_id === user?.id || can("tasks.manage");
  const closed = task.status === "done" || task.status === "cancelled";

  const move = useMutation({
    mutationFn: (status: string) => apiFetch<TaskItem>(`/tasks/${task.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  const tone = { assigned: "neutral", received: "primary", started: "warning", done: "success", cancelled: "neutral" } as const;
  const Icon = next === "received" ? InboxIcon : next === "started" ? Play : Check;

  return (
    <li className={cx("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", closed && "opacity-60")}>
      <div className="min-w-48 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {task.priority === "high" && <Flag className="size-4 text-danger" aria-label={t("tasks.priorities.high")} />}
          <span className={cx("font-medium", task.status === "done" && "line-through")}>{task.title}</span>
          {task.task_template_id && (
            <Badge>
              <Repeat className="size-3" aria-hidden />
              {t("tasks.recurringBadge")}
            </Badge>
          )}
          {task.overdue && <Badge tone="danger">{t("tasks.overdue", { date: formatDate(task.due_on, locale) })}</Badge>}
        </div>
        {task.description && <p className="mt-0.5 text-sm text-muted">{task.description}</p>}
        <p className="mt-0.5 text-xs text-muted">
          {showAssignee && <span className="font-medium text-foreground/80">{task.assignee.name} · </span>}
          <Badge tone={tone[task.status]}>{t(`tasks.statuses.${task.status}`)}</Badge>
          {task.done_at && <span className="ms-2">{t("tasks.doneAt", { time: formatTime(task.done_at, locale) })}</span>}
        </p>
      </div>
      {!closed && mineToMove && (
        <div className="flex gap-1.5">
          {next && (
            <Button size="sm" variant={next === "done" ? "primary" : "secondary"} onClick={() => move.mutate(next)} loading={move.isPending}>
              <Icon className="size-3.5" />
              {t(`tasks.actions.${next}`)}
            </Button>
          )}
          {next !== "done" && (
            <Button size="sm" variant="ghost" onClick={() => move.mutate("done")} disabled={move.isPending}>
              <Check className="size-3.5" />
              {t("tasks.actions.done")}
            </Button>
          )}
          {can("tasks.manage") && (
            <button
              type="button"
              onClick={() => move.mutate("cancelled")}
              className="grid size-8 place-items-center rounded-lg text-danger hover:bg-danger-soft"
              aria-label={t("tasks.cancel")}
              title={t("tasks.cancel")}
            >
              <Ban className="size-4" />
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Recurring() {
  const t = useTranslations("tasks");
  const { branch } = useSession();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["task-templates", branch?.id], queryFn: () => apiFetch<TaskTemplate[]>("/task-templates") });
  const toggle = useMutation({
    mutationFn: (tpl: TaskTemplate) => apiFetch(`/task-templates/${tpl.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !tpl.is_active }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["task-templates"] }),
  });
  const days = t.raw("weekdays") as string[];
  const when = (tpl: TaskTemplate) =>
    tpl.recurrence === "daily" ? t("recurrences.daily") : tpl.recurrence === "weekly" ? t("everyWeekday", { day: days[tpl.weekday ?? 0] }) : t("everyMonthDay", { day: tpl.month_day ?? 1 });

  if (isLoading || !data) return <Spinner />;
  return (
    <Card>
      {data.length === 0 ? (
        <EmptyState icon={<Repeat className="size-8" />}>{t("noRecurring")}</EmptyState>
      ) : (
        <ul className="divide-y divide-border">
          {data.map((tpl) => (
            <li key={tpl.id} className={cx("flex flex-wrap items-center gap-4 px-4 py-3", !tpl.is_active && "opacity-60")}>
              <div className="min-w-48 flex-1">
                <div className="flex items-center gap-2 font-medium">
                  {tpl.priority === "high" && <Flag className="size-4 text-danger" aria-label={t("priorities.high")} />}
                  {tpl.title}
                  {!tpl.is_active && <Badge>{t("paused")}</Badge>}
                </div>
                <p className="text-xs text-muted">
                  {when(tpl)} · {tpl.assignee.name}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => toggle.mutate(tpl)} disabled={toggle.isPending}>
                {tpl.is_active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                {tpl.is_active ? t("pause") : t("resume")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function useAssignees(enabled = true) {
  const { branch } = useSession();
  return useQuery({ queryKey: ["assignees", branch?.id], queryFn: () => apiFetch<Assignee[]>("/tasks/assignees"), enabled });
}

function TaskForm({ recurring, onDone }: { recurring: boolean; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const assignees = useAssignees();
  const [recurrence, setRecurrence] = useState<TaskTemplate["recurrence"]>("daily");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const days = t.raw("tasks.weekdays") as string[];
  const save = useMutation({
    mutationFn: (body: object) => apiFetch(recurring ? "/task-templates" : "/tasks", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-templates"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {
      title: f.get("title"),
      description: f.get("description") || null,
      assignee_id: Number(f.get("assignee_id")),
      priority: f.get("priority"),
    };
    if (recurring) {
      body.recurrence = recurrence;
      if (recurrence === "weekly") body.weekday = Number(f.get("weekday"));
      if (recurrence === "monthly") body.month_day = Number(f.get("month_day"));
    } else body.due_on = f.get("due_on");
    save.mutate(body);
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("tasks.titleField")} error={errors.title} className="sm:col-span-2">
        <Input name="title" required maxLength={255} autoFocus />
      </Field>
      <Field label={t("tasks.description")} hint={t("common.optional")} className="sm:col-span-2">
        <Textarea name="description" rows={2} maxLength={2000} />
      </Field>
      <Field label={t("tasks.assignee")} error={errors.assignee_id}>
        <Select name="assignee_id" required defaultValue="">
          <option value="" disabled>
            —
          </option>
          {assignees.data?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.roles.map((r) => t(`roles.${r}`)).join("، ")})
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("tasks.priority")}>
        <Select name="priority" defaultValue="normal">
          <option value="normal">{t("tasks.priorities.normal")}</option>
          <option value="high">{t("tasks.priorities.high")}</option>
        </Select>
      </Field>
      {recurring ? (
        <>
          <Field label={t("tasks.recurrence")}>
            <Select value={recurrence} onChange={(e) => setRecurrence(e.target.value as TaskTemplate["recurrence"])}>
              {(["daily", "weekly", "monthly"] as const).map((r) => (
                <option key={r} value={r}>
                  {t(`tasks.recurrences.${r}`)}
                </option>
              ))}
            </Select>
          </Field>
          {recurrence === "weekly" && (
            <Field label={t("tasks.weekday")} error={errors.weekday}>
              <Select name="weekday" defaultValue={String(new Date().getDay())}>
                {days.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {recurrence === "monthly" && (
            <Field label={t("tasks.monthDay")} error={errors.month_day}>
              <Input name="month_day" type="number" min={1} max={28} defaultValue={1} required dir="ltr" />
            </Field>
          )}
        </>
      ) : (
        <Field label={t("tasks.dueOn")} error={errors.due_on}>
          <Input name="due_on" type="date" required min={isoDate()} defaultValue={isoDate()} dir="ltr" />
        </Field>
      )}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
