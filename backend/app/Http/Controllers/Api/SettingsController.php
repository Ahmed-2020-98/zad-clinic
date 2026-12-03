<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Clinic;
use App\Models\Store;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

/** Branches, clinics and role permissions (M-18 settings). */
class SettingsController extends Controller
{
    public function branches()
    {
        return Branch::query()->with(['clinics' => fn ($q) => $q->orderBy('id')])->orderBy('id')->get();
    }

    public function updateBranch(Request $request, Branch $branch): Branch
    {
        $branch->update($request->validate([
            'name_ar' => ['sometimes', 'string', 'max:255'],
            'name_en' => ['sometimes', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'regex:/^\+?[0-9]{8,15}$/'],
            'whatsapp' => ['nullable', 'regex:/^\+?[0-9]{8,15}$/'],
            'maps_url' => ['nullable', 'url', 'max:500'],
            'review_url' => ['nullable', 'url', 'max:500'],
        ]));
        activity('settings')->performedOn($branch)->causedBy($request->user())->log('branch_updated');

        return $branch->load('clinics');
    }

    public function storeClinic(Request $request, Branch $branch): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:100', Rule::unique('clinics')->where('branch_id', $branch->id)]]);
        $clinic = $branch->clinics()->create($data);
        Store::ensureForBranch($branch); // every clinic gets its consumable store
        activity('settings')->performedOn($clinic)->causedBy($request->user())->log('clinic_created');

        return response()->json($clinic, 201);
    }

    /** Rename or (de)activate. Clinics are never deleted because appointments point at them. */
    public function updateClinic(Request $request, Clinic $clinic): Clinic
    {
        $clinic->update($request->validate([
            'name' => ['sometimes', 'string', 'max:100', Rule::unique('clinics')->where('branch_id', $clinic->branch_id)->ignore($clinic)],
            'is_active' => ['sometimes', 'boolean'],
        ]));
        activity('settings')->performedOn($clinic)->causedBy($request->user())->log('clinic_updated');

        return $clinic;
    }

    public function roles(): array
    {
        return [
            'permissions' => Permissions::ALL,
            'roles' => Role::query()->with('permissions:id,name')->orderBy('id')->get()
                ->map(fn (Role $r) => ['name' => $r->name, 'permissions' => $r->permissions->pluck('name')->values(), 'locked' => $r->name === 'owner'])
                ->values(),
        ];
    }

    /** Owner only. The owner role always keeps every permission. */
    public function updateRole(Request $request, Role $role): array
    {
        abort_unless($request->user()->hasRole('owner'), 403);
        abort_if($role->name === 'owner', 422, __('The owner role always has every permission.'));
        $data = $request->validate([
            'permissions' => ['present', 'array'],
            'permissions.*' => [Rule::in(Permissions::ALL)],
        ]);

        $role->syncPermissions($data['permissions']);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        activity('settings')->causedBy($request->user())->withProperties(['role' => $role->name, 'permissions' => $data['permissions']])->log('role_permissions_updated');

        return $this->roles();
    }
}
