<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** M-15: the phone directory of suppliers, technicians and maintenance, shared by both branches. */
class ContactController extends Controller
{
    public function index(Request $request)
    {
        $data = $request->validate([
            'kind' => ['nullable', Rule::in(Contact::KINDS)],
            'q' => ['nullable', 'string', 'max:100'],
        ]);

        return Contact::query()
            ->when($data['kind'] ?? null, fn ($q, $v) => $q->where('kind', $v))
            ->when($data['q'] ?? null, fn ($q, $v) => $q->where(fn ($w) => $w->where('name', 'like', "%{$v}%")
                ->orWhere('company', 'like', "%{$v}%")->orWhere('specialty', 'like', "%{$v}%")->orWhere('phone', 'like', "{$v}%")))
            ->orderByDesc('is_active')->orderBy('kind')->orderBy('name')
            ->get();
    }

    public function store(Request $request): JsonResponse
    {
        $contact = Contact::create($this->validated($request) + ['created_by' => $request->user()->id]);

        return response()->json($contact, 201);
    }

    public function update(Request $request, Contact $contact): Contact
    {
        $contact->update($this->validated($request, true));

        return $contact;
    }

    private function validated(Request $request, bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';

        return $request->validate([
            'kind' => [$required, Rule::in(Contact::KINDS)],
            'name' => [$required, 'string', 'max:255'],
            'company' => ['nullable', 'string', 'max:255'],
            'phone' => [$required, 'string', 'regex:/^\+?[0-9]{8,15}$/'],
            'phone_alt' => ['nullable', 'string', 'regex:/^\+?[0-9]{8,15}$/'],
            'email' => ['nullable', 'email', 'max:255'],
            'specialty' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
