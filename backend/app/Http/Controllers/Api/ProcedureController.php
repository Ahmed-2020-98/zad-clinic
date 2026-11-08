<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Procedure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** M-04: priced procedure catalogue. */
class ProcedureController extends Controller
{
    public function index()
    {
        return Procedure::query()->where('is_active', true)->orderBy('category')->orderBy('name_ar')->get();
    }

    public function all()
    {
        return Procedure::query()->orderByDesc('is_active')->orderBy('category')->orderBy('name_ar')->get();
    }

    public function store(Request $request): JsonResponse
    {
        return response()->json(Procedure::create($this->validated($request)), 201);
    }

    /** Price changes apply to new diagnoses only; existing plan items keep their snapshot price. */
    public function update(Request $request, Procedure $procedure): Procedure
    {
        $procedure->update($this->validated($request, $procedure));

        return $procedure;
    }

    private function validated(Request $request, ?Procedure $procedure = null): array
    {
        $required = $procedure ? 'sometimes' : 'required';

        return $request->validate([
            'name_ar' => [$required, 'string', 'max:255', Rule::unique('procedures', 'name_ar')->ignore($procedure)],
            'name_en' => [$required, 'string', 'max:255'],
            'category' => [$required, Rule::in(Procedure::CATEGORIES)],
            'scope' => [$required, Rule::in(Procedure::SCOPES)],
            'price' => [$required, 'integer', 'min:0', 'max:100000000'],
            'requires_lab' => ['sometimes', 'boolean'],
            'is_implant' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
