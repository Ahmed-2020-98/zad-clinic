<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\User;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use PragmaRX\Google2FA\Google2FA;

class AuthController extends Controller
{
    /** Log in with mobile or email and password. */
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'login' => ['required', 'string', 'max:255'],
            'password' => ['required', 'string'],
            'remember' => ['sometimes', 'boolean'],
        ]);

        $user = User::query()
            ->where('email', $data['login'])
            ->orWhere('phone', $data['login'])
            ->first();

        if (! $user || ! $user->is_active || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['login' => __('auth.failed')]);
        }

        if ($user->hasTwoFactorEnabled()) {
            $request->session()->put('login.2fa', ['id' => $user->id, 'remember' => (bool) ($data['remember'] ?? false)]);

            return response()->json(['two_factor' => true]);
        }

        Auth::guard('web')->login($user, (bool) ($data['remember'] ?? false));
        $request->session()->regenerate();

        return response()->json(['two_factor' => false, 'user' => $this->profile($user)]);
    }

    /** Second step for users with 2FA enabled. */
    public function twoFactorChallenge(Request $request, Google2FA $google2fa): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string']]);
        $pending = $request->session()->get('login.2fa');
        $user = $pending ? User::find($pending['id']) : null;

        if (! $user || ! $google2fa->verifyKey($user->two_factor_secret, $data['code'])) {
            throw ValidationException::withMessages(['code' => __('The code is invalid.')]);
        }

        $request->session()->forget('login.2fa');
        Auth::guard('web')->login($user, $pending['remember']);
        $request->session()->regenerate();

        return response()->json(['user' => $this->profile($user)]);
    }

    /** Start 2FA enrolment: returns a secret and a QR code (SVG). */
    public function twoFactorSetup(Request $request, Google2FA $google2fa): JsonResponse
    {
        $user = $request->user();
        abort_if($user->hasTwoFactorEnabled(), 409, __('Two-factor authentication is already enabled.'));

        $secret = $google2fa->generateSecretKey();
        $user->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => null])->save();

        $url = $google2fa->getQRCodeUrl(config('app.name'), $user->email ?? $user->phone, $secret);
        $svg = (new Writer(new ImageRenderer(new RendererStyle(200), new SvgImageBackEnd)))->writeString($url);

        return response()->json(['secret' => $secret, 'qr_svg' => $svg]);
    }

    /** Confirm 2FA enrolment with a code from the authenticator app. */
    public function twoFactorConfirm(Request $request, Google2FA $google2fa): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string']]);
        $user = $request->user();

        if (! $user->two_factor_secret || ! $google2fa->verifyKey($user->two_factor_secret, $data['code'])) {
            throw ValidationException::withMessages(['code' => __('The code is invalid.')]);
        }

        $user->forceFill(['two_factor_confirmed_at' => now()])->save();
        activity('auth')->causedBy($user)->log('two_factor_enabled');

        return response()->json(['user' => $this->profile($user->fresh())]);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['ok' => true]);
    }

    /** The signed-in user with roles, permissions and the branches they may use. */
    public function me(Request $request): JsonResponse
    {
        return response()->json(['user' => $this->profile($request->user())]);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $data = $request->validate(['locale' => ['required', 'in:ar,en']]);
        $request->user()->update($data);

        return response()->json(['user' => $this->profile($request->user())]);
    }

    private function profile(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone,
            'locale' => $user->locale,
            'roles' => $user->getRoleNames()->values(),
            'permissions' => $user->getAllPermissions()->pluck('name')->values(),
            'two_factor_enabled' => $user->hasTwoFactorEnabled(),
            'two_factor_setup_required' => $user->requiresTwoFactor() && ! $user->hasTwoFactorEnabled(),
            'branches' => Branch::query()
                ->whereIn('id', $user->accessibleBranchIds())
                ->with(['clinics' => fn ($q) => $q->where('is_active', true)->orderBy('id')])
                ->orderBy('id')
                ->get(['id', 'code', 'name_ar', 'name_en', 'address', 'phone', 'whatsapp']),
        ];
    }
}
