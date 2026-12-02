<?php

namespace App\Console\Commands;

use App\Models\Branch;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

/**
 * First sign-in on a clean installation: production seeds roles, branches and the catalogue but
 * no users. Run it over SSH so the password is typed on the server and never leaves it.
 */
class CreateOwner extends Command
{
    protected $signature = 'users:create-owner {--force : Create another owner even if one exists}';

    protected $description = 'Create the centre owner account (all branches); asks for the password without showing it';

    public function handle(): int
    {
        if (User::role('owner')->exists() && ! $this->option('force')) {
            $this->error('An owner already exists. Add more staff from the dashboard, or pass --force.');

            return self::FAILURE;
        }
        if (! Branch::exists()) {
            $this->error('No branches yet. Run: php artisan db:seed --force');

            return self::FAILURE;
        }

        $data = [
            'name' => $this->ask('Full name'),
            'phone' => $this->ask('Mobile (used to sign in)'),
            'email' => $this->ask('Email (optional)') ?: null,
            'password' => $this->secret('Password (at least 8 characters)'),
        ];
        $confirm = $this->secret('Password again');

        $validator = Validator::make($data + ['password_confirmation' => $confirm], [
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'regex:/^\+?[0-9]{8,15}$/', 'unique:users,phone'],
            'email' => ['nullable', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);
        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $message) {
                $this->error($message);
            }

            return self::FAILURE;
        }

        $user = DB::transaction(function () use ($data) {
            $user = User::create($data + ['is_active' => true]);
            $user->syncRoles(['owner']);
            $user->branches()->sync(Branch::pluck('id'));

            return $user;
        });

        $this->info("Owner created: {$user->name} ({$user->phone}). Sign in to the dashboard and set up the authenticator app.");

        return self::SUCCESS;
    }
}
