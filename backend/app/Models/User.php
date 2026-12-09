<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Traits\HasRoles;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, HasRoles, Notifiable;

    /** Roles that may see every branch. */
    public const GLOBAL_ROLES = ['owner', 'admin'];

    /** Roles that must use two-factor authentication. */
    public const TWO_FACTOR_ROLES = ['owner', 'admin'];

    protected $fillable = ['name', 'credentials', 'email', 'phone', 'password', 'locale', 'is_active'];

    protected $hidden = ['password', 'remember_token', 'two_factor_secret'];

    /** Same as the column default, so a user created in this request is active before it is reloaded. */
    protected $attributes = ['is_active' => true];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
            'two_factor_secret' => 'encrypted',
            'two_factor_confirmed_at' => 'datetime',
        ];
    }

    /**
     * Signs the user out on every device: open sessions and "remember me" cookies, which would
     * otherwise sign them straight back in after a deactivation or a password reset.
     */
    public function signOutEverywhere(): void
    {
        DB::table('sessions')->where('user_id', $this->id)->delete();
        $this->forceFill(['remember_token' => null])->saveQuietly();
    }

    public function branches(): BelongsToMany
    {
        return $this->belongsToMany(Branch::class);
    }

    public function profile(): HasOne
    {
        return $this->hasOne(EmployeeProfile::class);
    }

    public function contracts(): HasMany
    {
        return $this->hasMany(EmployeeContract::class)->orderByDesc('starts_on')->orderByDesc('id');
    }

    public function schedules(): HasMany
    {
        return $this->hasMany(DoctorSchedule::class);
    }

    public function seesAllBranches(): bool
    {
        return $this->hasAnyRole(self::GLOBAL_ROLES);
    }

    /**
     * TWO_FACTOR_ENABLED=false switches 2FA off for everyone (demo period): nobody is asked to
     * set it up or for a code. Secrets already saved are kept, so switching it back on restores them.
     */
    public function requiresTwoFactor(): bool
    {
        return config('auth.two_factor') && $this->hasAnyRole(self::TWO_FACTOR_ROLES);
    }

    public function hasTwoFactorEnabled(): bool
    {
        return config('auth.two_factor') && $this->two_factor_confirmed_at !== null && $this->two_factor_secret !== null;
    }

    /** Branch ids this user may work in. */
    public function accessibleBranchIds(): array
    {
        return $this->seesAllBranches()
            ? Branch::query()->pluck('id')->all()
            : $this->branches()->pluck('branches.id')->all();
    }

    public function canAccessBranch(int $branchId): bool
    {
        return in_array($branchId, $this->accessibleBranchIds(), true);
    }
}
