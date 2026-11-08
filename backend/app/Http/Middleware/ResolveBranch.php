<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Reads the working branch from the X-Branch-Id header and checks the user may use it.
 * Controllers read it with $request->attributes->get('branch_id').
 */
class ResolveBranch
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $allowed = $user->accessibleBranchIds();
        $requested = $request->header('X-Branch-Id');
        $branchId = $requested !== null ? (int) $requested : ($allowed[0] ?? null);

        if ($branchId === null || ! in_array($branchId, $allowed, true)) {
            return response()->json(['message' => __('You do not have access to this branch.'), 'code' => 'branch_forbidden'], 403);
        }

        $request->attributes->set('branch_id', $branchId);

        return $next($request);
    }
}
