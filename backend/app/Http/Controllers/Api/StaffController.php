<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\EmployeeContract;
use App\Models\EmployeeProfile;
use App\Models\User;
use App\Services\Performance;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** M-14: the employee file, contracts and performance of the people in the current branch. */
class StaffController extends Controller
{
    public function index(Request $request): array
    {
        [$from, $to] = $this->month($request);
        $branchId = $request->attributes->get('branch_id');
        $performance = new Performance($branchId, $from, $to);

        return $this->staff($branchId)
            // Spec: the admin manages everyone except the owner and admins; their files are the owner's to see.
            ->reject(fn (User $u) => ! $this->mayManage($request->user(), $u))
            ->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $u->name,
                'phone' => $u->phone,
                'is_active' => $u->is_active,
                'roles' => $u->roles->pluck('name'),
                'job_title' => $u->profile?->job_title,
                'hired_on' => $u->profile?->hired_on?->toDateString(),
                'contract' => $u->contracts->first(fn ($c) => $c->state === 'active')?->only(['id', 'type', 'starts_on', 'ends_on', 'state']),
                'tasks' => $performance->tasks($u),
            ])->values()->all();
    }

    public function show(Request $request, User $user): array
    {
        $this->ensureInBranch($request, $user);
        [$from, $to] = $this->month($request);

        return [
            'user' => $user->only(['id', 'name', 'phone', 'email', 'is_active']) + ['roles' => $user->roles->pluck('name')],
            'profile' => $user->profile,
            'contracts' => $user->contracts()->with('creator:id,name')->get(),
            'performance' => (new Performance($request->attributes->get('branch_id'), $from, $to))->report($user),
            'month' => $from->format('Y-m'),
        ];
    }

    public function updateProfile(Request $request, User $user): JsonResponse
    {
        $this->ensureInBranch($request, $user);
        $data = $request->validate([
            'job_title' => ['nullable', 'string', 'max:100'],
            'national_id' => ['nullable', 'digits:14'],
            'birth_date' => ['nullable', 'date', 'before:today'],
            'hired_on' => ['nullable', 'date'],
            'address' => ['nullable', 'string', 'max:255'],
            'emergency_contact' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);

        // Always 200: the file is edited in place, whether or not it existed yet.
        return response()->json(EmployeeProfile::updateOrCreate(['user_id' => $user->id], $data));
    }

    /** A new contract closes the one still running the day before it starts. */
    public function storeContract(Request $request, User $user): JsonResponse
    {
        $this->ensureInBranch($request, $user);
        $data = $request->validate([
            'type' => ['required', Rule::in(EmployeeContract::TYPES)],
            'starts_on' => ['required', 'date'],
            'ends_on' => ['nullable', 'date', 'after:starts_on'],
            'salary' => ['nullable', 'integer', 'min:0'],
            'working_hours' => ['nullable', 'string', 'max:100'],
            'terms' => ['nullable', 'string', 'max:5000'],
            'document' => ['nullable', 'file', 'max:10240', 'mimes:pdf,jpg,jpeg,png'],
        ]);
        $starts = Carbon::parse($data['starts_on']);

        $contract = DB::transaction(function () use ($request, $user, $data, $starts) {
            EmployeeContract::where('user_id', $user->id)->where('starts_on', '<', $starts->toDateString())
                ->where(fn ($q) => $q->whereNull('ends_on')->orWhere('ends_on', '>=', $starts->toDateString()))
                ->get()->each(fn (EmployeeContract $c) => $c->update(['ends_on' => $starts->copy()->subDay()]));

            $contract = EmployeeContract::create(collect($data)->except('document')->all() + ['user_id' => $user->id, 'created_by' => $request->user()->id]);
            if ($file = $request->file('document')) {
                $contract->update([
                    'document_path' => $file->store("contracts/{$user->id}", 'local'),
                    'document_name' => $file->getClientOriginalName(),
                ]);
            }

            return $contract;
        });

        return response()->json($contract->load('creator:id,name'), 201);
    }

    public function endContract(Request $request, EmployeeContract $contract): EmployeeContract
    {
        $this->ensureInBranch($request, User::findOrFail($contract->user_id));
        $data = $request->validate(['ends_on' => ['required', 'date', 'after_or_equal:'.$contract->starts_on->toDateString()]]);
        $contract->update($data);

        return $contract->load('creator:id,name');
    }

    public function document(Request $request, EmployeeContract $contract): StreamedResponse
    {
        $this->ensureInBranch($request, User::findOrFail($contract->user_id));
        abort_unless($contract->document_path, 404);

        return Storage::disk('local')->download($contract->document_path, $contract->document_name);
    }

    private function staff(int $branchId)
    {
        return User::query()
            ->whereHas('branches', fn ($q) => $q->whereKey($branchId))
            ->with(['roles:id,name', 'profile', 'contracts'])
            ->orderByDesc('is_active')->orderBy('name')
            ->get();
    }

    private function month(Request $request): array
    {
        $request->validate(['month' => ['nullable', 'date_format:Y-m']]);
        $from = Carbon::createFromFormat('Y-m-d', ($request->query('month') ?? now()->format('Y-m')).'-01')->startOfDay();

        return [$from, $from->copy()->endOfMonth()];
    }

    /**
     * The employee must work in the branch being viewed, and only the owner opens the file of an
     * owner or admin (national ID, contracts, salary): spec "Admin: everything except managing the owner/admins".
     */
    private function ensureInBranch(Request $request, User $user): void
    {
        abort_unless($user->branches()->whereKey($request->attributes->get('branch_id'))->exists(), 404);
        abort_unless($this->mayManage($request->user(), $user), 403, __('Only the owner can change this account.'));
    }

    private function mayManage(User $actor, User $target): bool
    {
        return $actor->hasRole('owner') || ! $target->hasAnyRole(User::GLOBAL_ROLES);
    }
}
