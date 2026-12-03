<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

/**
 * Staff accounts (M-18). Spec: the admin manages everyone except the owner and other admins;
 * only the owner can create or change owners and admins.
 */
class UserController extends Controller
{
    public function index(Request $request)
    {
        return User::query()
            ->with(['roles:id,name', 'branches:id,code,name_ar,name_en'])
            ->when($request->query('q'), fn ($q, $v) => $q->where(fn ($w) => $w->where('name', 'like', "%{$v}%")->orWhere('phone', 'like', "{$v}%")->orWhere('email', 'like', "{$v}%")))
            ->when($request->query('role'), fn ($q, $v) => $q->role($v))
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->get()
            ->map(fn (User $u) => $this->present($u));
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $this->ensureMayAssign($request->user(), $data['role']);

        $user = DB::transaction(function () use ($data) {
            $user = User::create([
                'name' => $data['name'],
                'credentials' => $data['credentials'] ?? null,
                'phone' => $data['phone'] ?? null,
                'email' => $data['email'] ?? null,
                'password' => $data['password'],
                'locale' => $data['locale'] ?? 'ar',
            ]);
            $user->syncRoles([$data['role']]);
            $user->branches()->sync($data['branch_ids'] ?? []);

            return $user;
        });

        activity('users')->performedOn($user)->causedBy($request->user())->withProperties(['role' => $data['role']])->log('created');

        return response()->json($this->present($user->fresh()), 201);
    }

    public function update(Request $request, User $user): array
    {
        $actor = $request->user();
        $this->ensureMayManage($actor, $user);
        $data = $this->validated($request, $user);

        if (isset($data['role'])) {
            $this->ensureMayAssign($actor, $data['role']);
            abort_if($actor->is($user) && $data['role'] !== $user->getRoleNames()->first(), 422, __('You cannot change your own role.'));
        }
        abort_if($actor->is($user) && ($data['is_active'] ?? true) === false, 422, __('You cannot deactivate your own account.'));

        DB::transaction(function () use ($user, $data) {
            $user->update(collect($data)->only(['name', 'credentials', 'phone', 'email', 'is_active', 'locale'])->all());
            if (isset($data['role'])) {
                $user->syncRoles([$data['role']]);
            }
            if (array_key_exists('branch_ids', $data)) {
                $user->branches()->sync($data['branch_ids'] ?? []);
            }
            if (($data['is_active'] ?? true) === false) {
                DB::table('sessions')->where('user_id', $user->id)->delete();
            }
        });

        activity('users')->performedOn($user)->causedBy($actor)->withProperties(collect($data)->except('password')->all())->log('updated');

        return $this->present($user->fresh());
    }

    /** Sets a new password chosen by the manager and signs the user out everywhere. */
    public function resetPassword(Request $request, User $user): JsonResponse
    {
        $this->ensureMayManage($request->user(), $user);
        $data = $request->validate(['password' => ['required', Password::min(8)]]);

        $user->update(['password' => $data['password']]);
        DB::table('sessions')->where('user_id', $user->id)->delete();
        activity('users')->performedOn($user)->causedBy($request->user())->log('password_reset');

        return response()->json(['ok' => true]);
    }

    /** Owner only: lets a user enrol in 2FA again (lost phone). */
    public function resetTwoFactor(Request $request, User $user): JsonResponse
    {
        abort_unless($request->user()->hasRole('owner'), 403);
        $user->forceFill(['two_factor_secret' => null, 'two_factor_confirmed_at' => null])->save();
        activity('users')->performedOn($user)->causedBy($request->user())->log('two_factor_reset');

        return response()->json(['ok' => true]);
    }

    private function validated(Request $request, ?User $user = null): array
    {
        $required = $user ? 'sometimes' : 'required';
        $contact = $user ? ['sometimes', 'nullable'] : ['nullable'];

        $data = $request->validate([
            'name' => [$required, 'string', 'max:255'],
            'credentials' => ['sometimes', 'nullable', 'string', 'max:500'],
            'phone' => [...$contact, 'regex:/^\+?[0-9]{8,15}$/', Rule::unique('users', 'phone')->ignore($user)],
            'email' => [...$contact, 'email', Rule::unique('users', 'email')->ignore($user)],
            'password' => [$user ? 'prohibited' : 'required', Password::min(8)],
            'role' => [$required, Rule::exists('roles', 'name')],
            'branch_ids' => ['sometimes', 'array'],
            'branch_ids.*' => ['integer', 'exists:branches,id'],
            'is_active' => ['sometimes', 'boolean'],
            'locale' => ['sometimes', 'in:ar,en'],
        ]);

        // Staff log in with mobile or email, so at least one must remain.
        $phone = array_key_exists('phone', $data) ? $data['phone'] : $user?->phone;
        $email = array_key_exists('email', $data) ? $data['email'] : $user?->email;
        if (! $phone && ! $email) {
            throw ValidationException::withMessages(['phone' => __('Enter a mobile number or an email address.')]);
        }

        return $data;
    }

    private function ensureMayAssign(User $actor, string $role): void
    {
        if (in_array($role, User::GLOBAL_ROLES, true) && ! $actor->hasRole('owner')) {
            abort(403, __('Only the owner can assign this role.'));
        }
    }

    private function ensureMayManage(User $actor, User $target): void
    {
        if ($target->hasAnyRole(User::GLOBAL_ROLES) && ! $actor->hasRole('owner') && ! $actor->is($target)) {
            abort(403, __('Only the owner can change this account.'));
        }
    }

    private function present(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'credentials' => $user->credentials,
            'phone' => $user->phone,
            'email' => $user->email,
            'locale' => $user->locale,
            'is_active' => $user->is_active,
            'role' => $user->roles->first()?->name,
            'two_factor_enabled' => $user->hasTwoFactorEnabled(),
            'branches' => $user->branches->map->only(['id', 'code', 'name_ar', 'name_en'])->values(),
            'created_at' => $user->created_at,
        ];
    }
}
