<?php

namespace App\Support;

/**
 * The permission catalogue and the five seeded roles (spec: Roles).
 * Roles are data and can be edited later; this is only the starting point.
 */
final class Permissions
{
    public const ALL = [
        'patients.view', 'patients.create', 'patients.update',
        'appointments.view', 'appointments.manage',
        'visits.view', 'visits.manage',
        'files.view', 'files.upload',
        'prescriptions.view', 'prescriptions.create',
        'catalog.manage',
        'treatment.view', 'treatment.manage', 'ortho.manage', 'procedures.manage',
        'billing.view', 'billing.collect', 'billing.discount', 'billing.override', 'billing.void',
        'leads.view', 'leads.manage',
        'users.manage', 'settings.manage', 'activity.view',
        'reports.profit',
    ];

    /** @return array<string, list<string>> */
    public static function roles(): array
    {
        return [
            'owner' => self::ALL,
            'admin' => array_values(array_diff(self::ALL, ['reports.profit'])),
            'doctor' => [
                'patients.view', 'patients.update', 'appointments.view', 'visits.view', 'visits.manage',
                'files.view', 'files.upload', 'prescriptions.view', 'prescriptions.create', 'catalog.manage',
                'treatment.view', 'treatment.manage', 'ortho.manage', 'billing.view',
            ],
            'reception' => [
                'patients.view', 'patients.create', 'patients.update', 'appointments.view', 'appointments.manage',
                'visits.view', 'visits.manage', 'files.view', 'files.upload', 'prescriptions.view',
                'leads.view', 'leads.manage',
                // Reception collects money and may approve a pay-before-service exception (spec).
                'treatment.view', 'billing.view', 'billing.collect', 'billing.override',
            ],
            'assistant' => ['patients.view', 'visits.view', 'files.view', 'files.upload', 'treatment.view'],
        ];
    }
}
