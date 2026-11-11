<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Task;
use App\Models\TaskTemplate;
use App\Models\User;
use App\Services\TaskGenerator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** M-14: daily and one-off tasks of the branch (replaces ClickUp). */
class TaskController extends Controller
{
    private const WITH = ['assignee:id,name', 'creator:id,name'];

    /**
     * `mine=1` (default for people without tasks.manage): my tasks due on the day plus anything
     * still open from before. Managers can list any day, person or status.
     */
    public function index(Request $request)
    {
        $data = $request->validate([
            'date' => ['nullable', 'date'],
            'assignee_id' => ['nullable', 'integer'],
            'status' => ['nullable', Rule::in(['open', 'done', 'cancelled', 'overdue'])],
            'mine' => ['nullable', 'boolean'],
        ]);
        $branchId = $request->attributes->get('branch_id');
        $day = isset($data['date']) ? Carbon::parse($data['date']) : today();
        // The scheduler makes the day's recurring tasks at midnight; this covers a missed run.
        if ($day->isToday()) {
            TaskGenerator::forDay($day, $branchId);
        }

        $mine = $request->boolean('mine') || ! $request->user()->can('tasks.manage');
        $open = ['assigned', 'received', 'started'];

        return Task::query()->inBranch($branchId)
            ->when($mine, fn ($q) => $q->where('assignee_id', $request->user()->id))
            ->when(! $mine && isset($data['assignee_id']), fn ($q) => $q->where('assignee_id', $data['assignee_id']))
            ->when(($data['status'] ?? null) === 'overdue', fn ($q) => $q->whereIn('status', $open)->whereDate('due_on', '<', today()->toDateString()),
                fn ($q) => $q->where(fn ($w) => $w
                    ->whereDate('due_on', $day->toDateString())
                    // Unfinished work from earlier days stays on the list until it is done.
                    ->orWhere(fn ($o) => $o->whereIn('status', $open)->whereDate('due_on', '<', $day->toDateString()))))
            ->when(($data['status'] ?? null) === 'open', fn ($q) => $q->whereIn('status', $open))
            ->when(in_array($data['status'] ?? null, ['done', 'cancelled'], true), fn ($q) => $q->where('status', $data['status']))
            ->with(self::WITH)
            ->orderByRaw("case when status in ('done','cancelled') then 1 else 0 end")
            ->orderByRaw("case when priority = 'high' then 0 else 1 end")
            ->orderBy('due_on')->orderBy('id')
            ->get();
    }

    /** People who can be given a task in this branch. */
    public function assignees(Request $request)
    {
        return User::query()->where('is_active', true)
            ->whereHas('branches', fn ($q) => $q->whereKey($request->attributes->get('branch_id')))
            ->with('roles:id,name')->orderBy('name')->get(['id', 'name'])
            ->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'roles' => $u->roles->pluck('name')]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $data['due_on'] = $request->validate(['due_on' => ['required', 'date', 'after_or_equal:today']])['due_on'];
        $task = Task::create($data + ['branch_id' => $request->attributes->get('branch_id'), 'created_by' => $request->user()->id]);

        return response()->json($task->load(self::WITH), 201);
    }

    /** The assignee moves the task forward: received → started → done. Managers can also cancel. */
    public function transition(Request $request, Task $task): Task
    {
        $this->ensureInBranch($request, $task);
        $data = $request->validate([
            'status' => ['required', Rule::in(['received', 'started', 'done', 'cancelled'])],
            'note' => ['nullable', 'string', 'max:500'],
        ]);
        $manager = $request->user()->can('tasks.manage');
        abort_unless($manager || $task->assignee_id === $request->user()->id, 403);
        abort_if(in_array($task->status, ['done', 'cancelled'], true), 422, __('This task is already closed.'));

        if ($data['status'] === 'cancelled') {
            abort_unless($manager, 403);
            $task->update(['status' => 'cancelled', 'note' => $data['note'] ?? $task->note]);

            return $task->load(self::WITH);
        }
        if (Task::FLOW[$data['status']] <= Task::FLOW[$task->status]) {
            throw ValidationException::withMessages(['status' => __('A task only moves forward.')]);
        }

        // Skipping a step (done straight away) still stamps the steps it passed.
        $stamps = [];
        foreach (['received' => 'received_at', 'started' => 'started_at', 'done' => 'done_at'] as $step => $column) {
            if (Task::FLOW[$step] <= Task::FLOW[$data['status']] && ! $task->{$column}) {
                $stamps[$column] = now();
            }
        }
        $task->update(['status' => $data['status'], 'note' => $data['note'] ?? $task->note] + $stamps);

        return $task->load(self::WITH);
    }

    public function templates(Request $request)
    {
        return TaskTemplate::query()->inBranch($request->attributes->get('branch_id'))
            ->with('assignee:id,name')->orderByDesc('is_active')->orderBy('title')->get();
    }

    public function storeTemplate(Request $request): JsonResponse
    {
        $data = $this->validated($request) + $this->recurrence($request);
        $branchId = $request->attributes->get('branch_id');
        $template = TaskTemplate::create($data + ['branch_id' => $branchId, 'created_by' => $request->user()->id]);
        TaskGenerator::forDay(today(), $branchId); // if it is due today, it shows up today

        return response()->json($template->load('assignee:id,name'), 201);
    }

    public function updateTemplate(Request $request, TaskTemplate $template): TaskTemplate
    {
        abort_unless((int) $template->branch_id === $request->attributes->get('branch_id'), 404);
        $data = $request->has('title') ? $this->validated($request) + $this->recurrence($request) : [];
        $data += $request->validate(['is_active' => ['sometimes', 'boolean']]);
        $template->update($data);

        return $template->load('assignee:id,name');
    }

    private function validated(Request $request): array
    {
        $branchId = $request->attributes->get('branch_id');
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'assignee_id' => ['required', 'integer', 'exists:users,id'],
            'priority' => ['nullable', Rule::in(['normal', 'high'])],
        ]);
        $assignee = User::find($data['assignee_id']);
        if (! $assignee->is_active || ! $assignee->branches()->whereKey($branchId)->exists()) {
            throw ValidationException::withMessages(['assignee_id' => __('Choose someone who works in this branch.')]);
        }

        return $data + ['priority' => $data['priority'] ?? 'normal'];
    }

    private function recurrence(Request $request): array
    {
        return $request->validate([
            'recurrence' => ['required', Rule::in(TaskTemplate::RECURRENCES)],
            'weekday' => ['nullable', 'required_if:recurrence,weekly', 'integer', 'between:0,6'],
            'month_day' => ['nullable', 'required_if:recurrence,monthly', 'integer', 'between:1,28'],
        ]);
    }

    private function ensureInBranch(Request $request, Task $task): void
    {
        abort_unless((int) $task->branch_id === $request->attributes->get('branch_id'), 404);
    }
}
